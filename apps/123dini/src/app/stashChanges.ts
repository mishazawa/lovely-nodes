// What to write to stash storage when the stash changes (ADR 0012). The stash is
// immutable and an unchanged entry keeps its geometry object, so comparing objects
// finds what changed. Pure; the IndexedDB edge is stashStorage.ts.
import type { GeometryStash } from "../cook/index.js";
import type { Geometry } from "../geometry/index.js";

export type StashChanges = {
  /** Entries that are new or hold another geometry. */
  readonly put: readonly (readonly [string, Geometry])[];
  /** Names no longer in the stash. */
  readonly remove: readonly string[];
};

export function stashChanges(before: GeometryStash, after: GeometryStash): StashChanges {
  const put: (readonly [string, Geometry])[] = [];
  const remove: string[] = [];
  for (const [name, geometry] of after) {
    if (before.get(name) !== geometry) put.push([name, geometry]);
  }
  for (const name of before.keys()) {
    if (!after.has(name)) remove.push(name);
  }
  return { put, remove };
}

export function hasChanges(changes: StashChanges): boolean {
  return changes.put.length > 0 || changes.remove.length > 0;
}
