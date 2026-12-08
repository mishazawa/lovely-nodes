// The stash kept in the browser's IndexedDB, so File Cache geometry survives a reload
// (ADR 0012). A geometry is stored as it is: IndexedDB's structured clone keeps its
// Maps and typed arrays, so there is no file format of our own. Edge code; tested in
// a real browser (stashStorage.dom.test.ts).
import type { GeometryStash } from "../cook/index.js";
import type { Geometry } from "../geometry/index.js";
import type { StashChanges } from "./stashChanges.js";

const STORE = "stash";

export type StashStorage = {
  /** Every stored entry, by name. */
  readonly load: () => Promise<GeometryStash>;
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

  async function load(): Promise<GeometryStash> {
    const transaction = db.transaction(STORE, "readonly");
    const store = transaction.objectStore(STORE);
    const [keys, values] = await Promise.all([
      promised<IDBValidKey[]>(() => store.getAllKeys()),
      promised<Geometry[]>(() => store.getAll()),
    ]);
    const stash = new Map<string, Geometry>();
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const geometry = values[i];
      // Geometry stored before edge groups (ADR 0015) has none.
      if (typeof key === "string" && geometry !== undefined) stash.set(key, { ...geometry, edgeGroups: geometry.edgeGroups ?? new Map() });
    }
    return stash;
  }

  function apply(changes: StashChanges): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      for (const [name, geometry] of changes.put) store.put(geometry, name);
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
