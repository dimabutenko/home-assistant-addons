// Browser test of the server storage with two devices. In a copy of the upstream source:
//   sh <addon>/web/apply.sh . && npm ci && APP_BASE=/ npm run build && npx playwright install chromium
//   node <addon>/tests/e2e.mjs <that directory>
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer, request } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const app = resolve(process.argv[2]);
const { chromium } = createRequire(join(app, "package.json"))("@playwright/test");
const data = mkdtempSync(join(tmpdir(), "dzen-e2e-"));
const server = spawn("python", [fileURLToPath(new URL("../server/server.py", import.meta.url)), "18098"],
  { env: { ...process.env, DATA_DIR: data }, stdio: "inherit" });

// What nginx does: static files, and api/ to the server (or "browser" mode, as on the direct port).
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml" };
let mode = "server";
const web = createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path.startsWith("/api/")) {
    if (mode === "browser") return res.end('{"mode":"browser"}');
    const proxy = request({ port: 18098, path, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    proxy.on("error", () => res.writeHead(502).end());
    return req.pipe(proxy);
  }
  let file = join(app, "dist", path);
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(app, "dist", "index.html");
  res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((done) => web.listen(18099, done));
const url = "http://localhost:18099/";

const browser = await chromium.launch();
const errors = [];
const device = async () => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return page;
};
const snapshot = async () => (await fetch("http://127.0.0.1:18098/api/snapshot")).json();
const stored = (page, key) => page.evaluate(async (k) => (await (await fetch("/api/snapshot")).json())
  .values.dzenanalytics?.[k], key);
const notice = (page) => page.locator("#dz-storage-notice");
const settle = (page) => page.waitForTimeout(2500);
const step = (text) => console.log(`ok - ${text}`);

try {
  // 1. A browser that already has data (stored the upstream way) uploads it.
  mode = "browser";
  const old = await device();
  await old.goto(url);
  await settle(old);
  await old.evaluate(() => new Promise((done, fail) => {
    const open = indexedDB.open("dzenanalytics");
    open.onsuccess = () => {
      const tx = open.result.transaction("meta", "readwrite");
      tx.objectStore("meta").put("test-token", "zenmoneyToken");
      tx.oncomplete = done;
      tx.onerror = fail;
    };
  }));
  await old.evaluate(() => localStorage.setItem("dzen.theme", "dark"));
  assert.equal((await snapshot()).rev, 0);
  // The token is fake: keep it away from the real service.
  await old.context().route(/api\.zenmoney\.ru|cbr-xml-daily/, (route) => route.abort());
  mode = "server";
  await old.reload();
  await settle(old);
  let state = await snapshot();
  assert.equal(state.migrated, true);
  assert.equal(state.values.dzenanalytics.zenmoneyToken, '"test-token"');
  assert.equal(state.local["dzen.theme"], "dark");
  step("browser data is migrated");

  // 2. A new device (or cleared browser data) gets everything.
  const fresh = await device();
  await fresh.context().route(/api\.zenmoney\.ru|cbr-xml-daily/, (route) => route.abort());
  await fresh.goto(url);
  await settle(fresh);
  assert.equal(await fresh.evaluate(() => localStorage.getItem("dzen.theme")), "dark");
  assert.equal(await stored(fresh, "zenmoneyToken"), '"test-token"');
  step("a new device has the token and the theme");

  // 3. Merely opening pages does not make each other stale.
  const before = (await snapshot()).rev;
  await fresh.reload();
  await settle(fresh);
  assert.equal((await snapshot()).rev, before, "opening the application must not write");
  step("reopening writes nothing");

  // 4. A page with outdated data is blocked and cannot overwrite.
  await old.reload();
  await settle(old);
  await fresh.reload();
  await settle(fresh);
  await fresh.evaluate(() => localStorage.setItem("dzen.theme", "light"));
  await settle(fresh);
  await old.evaluate(() => localStorage.setItem("dzen.theme", "system"));
  await notice(old).waitFor({ timeout: 15_000 });
  assert.equal((await snapshot()).local["dzen.theme"], "light");
  step("a stale page cannot overwrite");

  // 5. Reload brings it up to date.
  await old.getByRole("button", { name: "Reload" }).click();
  await settle(old);
  assert.equal(await notice(old).count(), 0);
  assert.equal(await old.evaluate(() => localStorage.getItem("dzen.theme")), "light");
  step("reload brings the page up to date");

  // 6. The application's own data layer: demo data reaches the server and another device.
  const demo = await device();
  await demo.goto(`${url}?demo`);
  await demo.waitForTimeout(8000);
  state = await snapshot();
  const demoDb = Object.keys(state.values).find((name) => state.values[name]["#transactions"]?.length > 1000);
  assert.ok(demoDb, `demo transactions are stored; databases: ${Object.keys(state.values)}`);
  assert.equal(await notice(demo).count(), 0);
  assert.match(state.local["dzenanalytics:profiles"], /демо/, "the new profile survives the reload that follows it");
  step("application data is stored through the replaced layer");

  assert.deepEqual(errors, []);
  console.log("PASSED");
} finally {
  await browser.close();
  web.close();
  server.kill();
  await new Promise((done) => server.once("exit", done));
  rmSync(data, { recursive: true, force: true });
}
