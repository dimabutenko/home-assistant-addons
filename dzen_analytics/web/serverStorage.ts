// Client of the add-on's storage server (see the add-on's ARCHITECTURE.md).
import { openDB } from "idb";
import { encode } from "./codec";
import { dbNameFor, readProfiles } from "./profiles";

export type Op =
  | { op: "put"; db: string; key: string; value: string }
  | { op: "del"; db: string; key: string }
  | { op: "drop"; db: string }
  | { op: "local"; key: string; value: string | null };

interface Snapshot {
  rev: number;
  migrated: boolean;
  values: Record<string, Record<string, string>>;
  local: Record<string, string>;
}

const API = `${import.meta.env.BASE_URL}api/`;
const POLL_MS = 10_000;
const RENEW_MS = 20_000;
const RETRY_MS = 1_000;
const LOCK_TRIES = 180;

/** localStorage keys shared between devices; the rest stays in the browser. */
const DEVICE_KEYS = ["dzenanalytics:activeProfile", "dzenanalytics:chunkReload", "dzenanalytics:switching",
  "dzenanalytics:demoReturn"];
export const isSharedKey = (key: string) => /^(dzen[.:-]|dzenanalytics:|lastOperationAccount:)/.test(key)
  && !DEVICE_KEYS.includes(key);

const session = Math.random().toString(36).slice(2) + Date.now().toString(36);
let active = false;
let rev = 0;
let stale = false;
let values = new Map<string, Map<string, string>>();
let local = new Map<string, string>();

export const isServerMode = () => active;

export function database(name: string): Map<string, string> {
  let map = values.get(name);
  if (!map) values.set(name, (map = new Map()));
  return map;
}

async function request(path: string, body?: unknown): Promise<{ status: number; data: any }> {
  let init: RequestInit = { cache: "no-store" };
  if (body !== undefined) {
    const headers: Record<string, string> = { "Content-Type": "application/json", "X-Dzen-Storage": "1" };
    let payload: BodyInit = JSON.stringify(body);
    if (payload.length > 64_000 && typeof CompressionStream !== "undefined") {
      payload = await new Response(new Blob([payload]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
    }
    init = { method: "POST", headers, body: payload, cache: "no-store" };
  }
  const response = await fetch(API + path, init);
  return { status: response.status, data: await response.json() };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ── Notice ───────────────────────────────────────────────────────────────────

function block(message: string): void {
  if (document.getElementById("dz-storage-notice")) return;
  const overlay = document.createElement("div");
  overlay.id = "dz-storage-notice";
  overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;gap:16px;"
    + "align-items:center;justify-content:center;padding:24px;text-align:center;background:rgba(0,0,0,.82);"
    + "color:#fff;font:16px system-ui,sans-serif";
  const text = document.createElement("p");
  text.textContent = message;
  const button = document.createElement("button");
  button.textContent = "Reload";
  button.style.cssText = "padding:8px 24px;border:0;border-radius:8px;background:#fff;color:#000;cursor:pointer";
  // Not location.reload(): in the iOS app, reloading an inner page of the panel ended in "404: Not Found", while
  // opening the panel again worked. So open its start page.
  button.onclick = () => location.assign(import.meta.env.BASE_URL);
  overlay.append(text, button);
  document.body.append(overlay);
}

function markStale(): void {
  stale = true;
  block("The data was changed on another device or tab. Reload to continue; your last change may not be saved.");
}

// ── Writes ───────────────────────────────────────────────────────────────────

let pending: Op[] = [];
let tail: Promise<void> = Promise.resolve();
let sending = false;
let queued = false;

async function send(): Promise<void> {
  queued = false;
  const ops = pending;
  pending = [];
  if (stale) throw new Error("Not saved: the data was changed elsewhere, reload the page");
  sending = true;
  try {
    for (;;) {
      const { status, data } = await request("write", { session, base: rev, ops });
      if (status === 200) {
        rev = data.rev;
        return;
      }
      if (status === 409 && data.reason === "locked") {
        await sleep(RETRY_MS);
        continue;
      }
      if (status === 409) {
        markStale();
        throw new Error("Not saved: the data was changed elsewhere, reload the page");
      }
      throw new Error(`Not saved: storage answered ${status}`);
    }
  } catch (error) {
    // Memory no longer matches the server, so nothing else may be written from this page.
    if (!stale) {
      stale = true;
      block("Saving to the add-on storage failed. Reload to continue; your last change may not be saved.");
    }
    throw error;
  } finally {
    sending = false;
  }
}

/** Queue operations; those queued while a request is in flight travel together in the next one. */
export function commit(ops: Op[]): Promise<void> {
  if (ops.length === 0) return tail;
  pending.push(...ops);
  if (!queued) {
    queued = true;
    tail = tail.then(send, send);
  }
  return tail;
}

/** Resolves when the queued writes are done; a failure is shown by the notice. */
export const flushStorage = (): Promise<void> => tail.catch(() => {});

// ── Freshness and lease ──────────────────────────────────────────────────────

async function isOutdated(): Promise<boolean> {
  const before = rev;
  const { data } = await request("rev");
  return !sending && !queued && rev === before && data.rev !== rev;
}

/** Fail unless this page still has the current data. */
export async function assertFresh(): Promise<void> {
  if (!active) return;
  await tail;
  if (stale || (await isOutdated())) {
    markStale();
    throw new Error("The data was changed elsewhere, reload the page");
  }
}

/** Run `fn` while no other page may write. */
export function withServerLock<T>(fn: () => Promise<T>): Promise<T> {
  return active ? locked(fn) : fn();
}

async function locked<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await tail;
    if (stale) throw new Error("The data was changed elsewhere, reload the page");
    const { status, data } = await request("lock", { session, base: rev });
    if (status === 200) break;
    if (status === 409 && data.reason === "stale") markStale();
    else if (attempt >= LOCK_TRIES) throw new Error("Another device is synchronizing, try again later");
    else await sleep(RETRY_MS);
  }
  const renew = setInterval(() => void request("lock", { session, base: rev }).catch(() => {}), RENEW_MS);
  try {
    return await fn();
  } finally {
    clearInterval(renew);
    await tail.catch(() => {});
    await request("unlock", { session }).catch(() => {});
  }
}

function watch(): void {
  const check = async (reload: boolean) => {
    try {
      if (!stale && !(await isOutdated())) return;
    } catch {
      return; // unreachable now; the next write reports it
    }
    if (reload) location.reload();
    else markStale();
  };
  // Only a page that was hidden reloads by itself, so two visible windows cannot reload each other in a loop.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void check(true);
  });
  setInterval(() => {
    if (document.visibilityState === "visible") void check(false);
  }, POLL_MS);
  window.addEventListener("beforeunload", (event) => {
    if (!stale && (sending || queued)) event.preventDefault();
  });
  window.addEventListener("pagehide", () => {
    void fetch(`${API}unlock`, { method: "POST", keepalive: true, headers: { "X-Dzen-Storage": "1" },
      body: JSON.stringify({ session }) }).catch(() => {});
  });
}

// ── localStorage ─────────────────────────────────────────────────────────────

function sharedKeys(): string[] {
  return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(isSharedKey);
}

function mirrorLocalStorage(): void {
  const { setItem, removeItem } = Storage.prototype;
  const save = (key: string, value: string | null) => {
    if (stale || (local.get(key) ?? null) === value) return;
    if (value === null) local.delete(key);
    else local.set(key, value);
    void commit([{ op: "local", key, value }]).catch(() => {});
  };
  Storage.prototype.setItem = function (key: string, value: string) {
    setItem.call(this, key, value);
    if (this === localStorage && isSharedKey(key)) save(key, String(value));
  };
  Storage.prototype.removeItem = function (key: string) {
    removeItem.call(this, key);
    if (this === localStorage && isSharedKey(key)) save(key, null);
  };
}

// ── Start ────────────────────────────────────────────────────────────────────

/** What this browser stored before the server did, or null if there is no token and no transactions. */
async function readBrowserData(): Promise<Op[] | null> {
  const existing = new Set((await indexedDB.databases()).map((d) => d.name));
  const ops: Op[] = [];
  let real = false;
  for (const profile of readProfiles()) {
    const name = dbNameFor(profile.id);
    if (!existing.has(name)) continue;
    const db = await openDB(name);
    if (db.objectStoreNames.contains("transactions") && db.objectStoreNames.contains("meta")) {
      const transactions = await db.getAll("transactions");
      if (transactions.length > 0) real = true;
      ops.push({ op: "put", db: name, key: "#transactions", value: encode(transactions) });
      for (const key of await db.getAllKeys("meta")) {
        if (key === "zenmoneyToken") real = true;
        ops.push({ op: "put", db: name, key: String(key), value: encode(await db.get("meta", key)) });
      }
    }
    db.close();
  }
  return real ? ops : null;
}

/** Must finish before the application is imported: it reads localStorage while loading. */
export async function initStorage(): Promise<void> {
  const health = await request("health");
  if (health.data.mode === "browser") return;
  if (health.data.mode !== "server") throw new Error("unexpected answer");

  const { status, data } = await request("snapshot");
  if (status !== 200) throw new Error(`storage answered ${status}`);
  const snapshot = data as Snapshot;
  rev = snapshot.rev;
  values = new Map(Object.entries(snapshot.values).map(([name, map]) => [name, new Map(Object.entries(map))]));
  local = new Map(Object.entries(snapshot.local));
  active = true;

  const upload = snapshot.migrated ? null : await readBrowserData();
  if (upload) {
    for (const name of values.keys()) upload.unshift({ op: "drop", db: name });
    values = new Map();
    for (const op of upload) if (op.op === "put") database(op.db).set(op.key, op.value);
    for (const key of sharedKeys()) {
      local.set(key, localStorage.getItem(key)!);
      upload.push({ op: "local", key, value: localStorage.getItem(key)! });
    }
    await commit(upload);
  } else if (snapshot.migrated) {
    for (const key of sharedKeys()) if (!local.has(key)) localStorage.removeItem(key);
  }
  for (const [key, value] of local) localStorage.setItem(key, value);

  mirrorLocalStorage();
  watch();
}
