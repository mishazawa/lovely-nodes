// What a stash entry looks like in IndexedDB (ADR 0012): the geometry as a structured
// clone, with a format number beside it. A Geometry stored by another version of the
// app may have another shape, so an entry whose number is not this one (or that has
// none: entries from before the number) is dropped on load rather than handed to the
// cook. Pure; the IndexedDB edge is stashStorage.ts.
import type { Geometry } from "../geometry/index.js";

/** The shape of `Geometry` as stored. Raise it whenever a change to `Geometry` would break a stored one. */
export const STASH_FORMAT = 1;

export type StoredEntry = { readonly format: number; readonly geometry: Geometry };

export function storedEntry(geometry: Geometry): StoredEntry {
  return { format: STASH_FORMAT, geometry };
}

export type ReadStash = {
  readonly stash: Map<string, Geometry>;
  /** Names of the entries left out: another format number, or none. */
  readonly dropped: readonly string[];
};

/** The stash from stored keys and values, in step; entries of another format are dropped. */
export function readStoredStash(keys: readonly unknown[], values: readonly unknown[]): ReadStash {
  const stash = new Map<string, Geometry>();
  const dropped: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const name = typeof key === "string" ? key : String(key);
    const value = values[i];
    if (typeof key === "string" && isCurrentEntry(value)) stash.set(name, value.geometry);
    else dropped.push(name);
  }
  return { stash, dropped };
}

function isCurrentEntry(value: unknown): value is StoredEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as { readonly format?: unknown; readonly geometry?: unknown };
  return entry.format === STASH_FORMAT && typeof entry.geometry === "object" && entry.geometry !== null;
}

/** The scene notice for dropped entries, or undefined when none were. */
export function droppedNotice(dropped: readonly string[]): string | undefined {
  if (dropped.length === 0) return undefined;
  const names = dropped.map((name) => `'${name}'`).join(", ");
  return `Stored File Cache entries from another version of the app were dropped: ${names}. Save them again.`;
}
