// The stash kept in the browser's IndexedDB, so File Cache geometry survives a reload
// (ADR 0012). A geometry is stored as it is, IndexedDB's structured clone keeping its
// Maps and typed arrays, with a format number beside it (storedStash.ts): entries of
// another number are dropped on load, and deleted. Edge code; tested in a real
// browser (stashStorage.dom.test.ts).
import type { StashChanges } from "./stashChanges.js";
import { readStoredStash, storedEntry, type ReadStash } from "./storedStash.js";

const STORE = "stash";

export type StashStorage = {
  /** Every stored entry of this format, by name, and the names of those dropped (and deleted) for being of another. */
  readonly load: () => Promise<ReadStash>;
  /** Writes the changes in one transaction. */
  readonly apply: (changes: StashChanges) => Promise<void>;
  readonly close: () => void;
};

/** Opens (creating if needed) the database `name`; rejects where IndexedDB is unavailable. */
export async function openStashStorage(name: string): Promise<StashStorage> {
  const db = await promised<IDBDatabase>(() => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    return request;
  });

  async function load(): Promise<ReadStash> {
    const transaction = db.transaction(STORE, "readonly");
    const store = transaction.objectStore(STORE);
    const [keys, values] = await Promise.all([
      promised<IDBValidKey[]>(() => store.getAllKeys()),
      promised<unknown[]>(() => store.getAll()),
    ]);
    const read = readStoredStash(keys, values);
    if (read.dropped.length > 0) {
      const removing = db.transaction(STORE, "readwrite").objectStore(STORE);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (key !== undefined && !(typeof key === "string" && read.stash.has(key))) removing.delete(key);
      }
    }
    return read;
  }

  function apply(changes: StashChanges): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      for (const [name, geometry] of changes.put) store.put(storedEntry(geometry), name);
      for (const name of changes.remove) store.delete(name);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("stash write failed"));
      transaction.onabort = () => reject(transaction.error ?? new Error("stash write aborted"));
    });
  }

  return { load, apply, close: () => db.close() };
}

function promised<T>(start: () => IDBRequest<T> | IDBOpenDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = start();
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}
