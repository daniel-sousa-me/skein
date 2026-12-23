/** The large store of the browser. It holds the patterns, with their pictures, and the photos. */
const NAME = "skein", STORES = ["photos", "patterns"] as const;

function open(): Promise<IDBDatabase> {
  return new Promise((done, failed) => {
    const request = indexedDB.open(NAME, 2);
    request.onupgradeneeded = () => { for (const s of STORES) if (!request.result.objectStoreNames.contains(s)) request.result.createObjectStore(s); };
    request.onerror = () => failed(request.error);
    request.onblocked = () => failed(new Error("The store is in use by an older page."));
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); done(request.result); };
  });
}

/** Runs one request, and answers when it is written. */
export async function withStore<T>(store: (typeof STORES)[number], mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((done, failed) => {
    const tx = db.transaction(store, mode), request = run(tx.objectStore(store));
    tx.oncomplete = () => { db.close(); done(request.result); };
    tx.onabort = tx.onerror = () => { db.close(); failed(tx.error); };
  });
}

/** Everything in a store, by its key. */
export async function readAll<T>(store: (typeof STORES)[number]): Promise<Map<string, T>> {
  const db = await open();
  return new Promise((done, failed) => {
    const tx = db.transaction(store, "readonly"), keys = tx.objectStore(store).getAllKeys(), values = tx.objectStore(store).getAll();
    tx.oncomplete = () => { db.close(); done(new Map(keys.result.map((k, i) => [String(k), values.result[i] as T]))); };
    tx.onabort = tx.onerror = () => { db.close(); failed(tx.error); };
  });
}
