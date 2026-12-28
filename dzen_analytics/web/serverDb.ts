// The functions of upstream's lib/db on top of the server storage. Memory changes at once, as a later read in
// IndexedDB would see an earlier write; unchanged values are not sent.
import type { Transaction, CurrencyRates, ImportMeta } from "../types";
import type * as browser from "./db.browser";
import { decode, encode } from "./codec";
import { tabProfileId, dbNameFor } from "./profiles";
import { commit, database, type Op } from "./serverStorage";

const TRANSACTIONS = "#transactions";
const name = () => dbNameFor(tabProfileId());

function write(changes: [string, unknown][], removed: string[] = []): Promise<void> {
  const db = name();
  const map = database(db);
  const ops: Op[] = [];
  for (const [key, value] of changes) {
    const text = encode(value);
    if (map.get(key) === text) continue;
    map.set(key, text);
    ops.push({ op: "put", db, key, value: text });
  }
  for (const key of removed) if (map.delete(key)) ops.push({ op: "del", db, key });
  return commit(ops);
}

function read(key: string): unknown {
  const text = database(name()).get(key);
  return text === undefined ? undefined : decode(text);
}

/** As the object store does: one row per id, ordered by id. */
function rows(txs: Transaction[]): Transaction[] {
  return [...new Map(txs.map((t) => [t.id, t])).values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const metaKeys = () => [...database(name()).keys()].filter((key) => key !== TRANSACTIONS);

export const serverDb: typeof browser = {
  saveTransactions: async (txs) => write([[TRANSACTIONS, rows(txs)]]),
  writeAll: async (data) => {
    const changes: [string, unknown][] = Object.entries(data.meta);
    if (data.transactions) changes.push([TRANSACTIONS, rows(data.transactions)]);
    await write(changes);
  },
  loadTransactions: async () => (read(TRANSACTIONS) as Transaction[] | undefined) ?? [],
  clearTransactions: async () => write([[TRANSACTIONS, []]]),
  saveRates: async (rates) => write([["rates", rates]]),
  loadRates: async () => (read("rates") as CurrencyRates) || null,
  saveImportMeta: async (meta) => write([["import", meta]]),
  loadImportMeta: async () => (read("import") as ImportMeta) || null,
  saveJSON: async (key, value) => write([[key, value]]),
  updateJSON: async <T>(key: string, update: (current: T | undefined) => T) =>
    write([[key, update(read(key) as T | undefined)]]),
  loadJSON: async <T>(key: string) => (read(key) as T) || null,
  deleteByPrefix: async (prefix) => {
    const keys = metaKeys().filter((key) => key.startsWith(prefix));
    await write([], keys);
    return keys.length;
  },
  clearAllExcept: async (keep) => write([[TRANSACTIONS, []]], metaKeys().filter((key) => !keep.includes(key))),
  updateMetaTogether: async (keys, transform) => {
    const next = transform(keys.map(read));
    await write(keys.map((key, i) => [key, next[i]]));
  },
};
