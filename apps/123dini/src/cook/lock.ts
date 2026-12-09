// The Lock flag (ADR 0022): a locked node outputs the geometry it had when it was
// locked, and the nodes above it are not cooked. That geometry is kept in the stash
// under `lock:<path>`, beside File Cache's names; the cook reads it (cook.ts) and this
// file keeps the stash in step with the flags. Pure: stash and cache are values passed
// in and returned; the app keeps them.
import type { Graph, Path } from "@lovely-nodes/core";
import { cook, LOCK_PREFIX, type CookCache, type GeometryStash } from "./cook.js";
import type { Geometry } from "../geometry/index.js";
import type { OperationLookup } from "./operationLookup.js";

/** The stash name a locked node's geometry is kept under. */
export function lockedName(path: Path): string {
  return LOCK_PREFIX + path;
}

/**
 * The stash with a geometry for every locked node and none for nodes no longer locked
 * (unlocked, deleted or renamed). A newly locked node keeps what it cooks to now.
 * `forget` drops every locked geometry first: another scene was opened, whose paths
 * mean other nodes. The same stash object when nothing changed.
 */
export function freezeLocked(
  graph: Graph,
  cache: CookCache,
  operationOf: OperationLookup,
  stash: GeometryStash,
  forget = false,
): { readonly stash: GeometryStash; readonly cache: CookCache } {
  let next: Map<string, Geometry> | undefined;
  const editable = () => (next ??= new Map(stash));
  for (const name of stash.keys()) {
    if (!name.startsWith(LOCK_PREFIX)) continue;
    if (forget || graph.nodes[name.slice(LOCK_PREFIX.length)]?.flags.lock !== true) editable().delete(name);
  }
  let current = cache;
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (node.flags.lock !== true || (next ?? stash).has(lockedName(path))) continue;
    // Cooked with what is frozen so far: a locked node above stays as it was locked.
    const result = cook(graph, path, current, operationOf, next ?? stash);
    current = result.cache;
    if (result.geometry !== undefined) editable().set(lockedName(path), result.geometry);
  }
  return { stash: next ?? stash, cache: current };
}
