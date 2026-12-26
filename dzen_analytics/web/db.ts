// Replaces upstream's lib/db at build time: the server storage behind ingress, IndexedDB otherwise.
import * as browser from "./db.browser";
import { serverDb } from "./serverDb";
import { isServerMode } from "./serverStorage";

const impl = (): typeof browser => (isServerMode() ? serverDb : browser);

export const saveTransactions: typeof browser.saveTransactions = (txs) => impl().saveTransactions(txs);
export const writeAll: typeof browser.writeAll = (data) => impl().writeAll(data);
export const loadTransactions: typeof browser.loadTransactions = () => impl().loadTransactions();
export const clearTransactions: typeof browser.clearTransactions = () => impl().clearTransactions();
export const saveRates: typeof browser.saveRates = (rates) => impl().saveRates(rates);
export const loadRates: typeof browser.loadRates = () => impl().loadRates();
export const saveImportMeta: typeof browser.saveImportMeta = (meta) => impl().saveImportMeta(meta);
export const loadImportMeta: typeof browser.loadImportMeta = () => impl().loadImportMeta();
export const saveJSON = <T>(key: string, value: T) => impl().saveJSON<T>(key, value);
export const updateJSON = <T>(key: string, update: (current: T | undefined) => T) => impl().updateJSON<T>(key, update);
export const loadJSON = <T>(key: string) => impl().loadJSON<T>(key);
export const deleteByPrefix: typeof browser.deleteByPrefix = (prefix) => impl().deleteByPrefix(prefix);
export const clearAllExcept: typeof browser.clearAllExcept = (keep) => impl().clearAllExcept(keep);
export const updateMetaTogether: typeof browser.updateMetaTogether = (keys, transform) =>
  impl().updateMetaTogether(keys, transform);
