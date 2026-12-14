// Thumbnails kept in the browser, by the key the add-on gives them. Without IndexedDB (a private window) nothing is kept.
const MAX = 600;
let db: Promise<IDBDatabase> | undefined;

const open = () => db ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('twinkly-clips', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('clips').createIndex('at', 'at');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});

const done = (tx: IDBTransaction) => new Promise<void>((ok, no) => {
  tx.oncomplete = () => ok();
  tx.onabort = () => no(tx.error);
});

export async function recallClips(ids: string[]): Promise<Map<string, Uint8Array[]>> {
  const out = new Map<string, Uint8Array[]>();
  try {
    const tx = (await open()).transaction('clips'), s = tx.objectStore('clips');
    for (const id of new Set(ids)) {
      const r = s.get(id);
      r.onsuccess = () => { if (r.result) out.set(id, r.result.frames); };
    }
    await done(tx);
  } catch { /* no storage */ }
  return out;
}

export async function keepClips(list: [string, Uint8Array[]][]) {
  try {
    const tx = (await open()).transaction('clips', 'readwrite'), s = tx.objectStore('clips');
    for (const [id, frames] of list) s.put({ at: Date.now(), frames }, id);
    const count = s.count();
    count.onsuccess = () => {
      let over = count.result - MAX;  // the ones kept longest ago go
      if (over <= 0) return;
      const cursor = s.index('at').openKeyCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c || over-- <= 0) return;
        s.delete(c.primaryKey);
        c.continue();
      };
    };
    await done(tx);
  } catch { /* no storage, or it is full */ }
}
