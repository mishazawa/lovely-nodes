import type { Graph } from "./graph.js";
import type { Path } from "./path.js";

/**
 * What a rewrite of a graph produced (ADR 0011). Kept beside the graph, never in it, so
 * saved JSON is unaffected.
 */
export type Rewrite = {
  readonly graph: Graph;
  /** Each node the rewrite created → every node of the graph before it that the new node replaces. */
  readonly origins: Readonly<Record<Path, readonly Path[]>>;
  /**
   * Each removed node at the end of a replaced chain → the node whose output now
   * stands where its output 0 was: the replacement's last node, or the node feeding a
   * chain that folded to nothing. A removed end with nothing to stand in for it is absent.
   */
  readonly replacedBy: Readonly<Record<Path, Path>>;
};

/** A rewrite that changed nothing: the same graph object, no origins. */
export function unchangedRewrite(graph: Graph): Rewrite {
  return { graph, origins: {}, replacedBy: {} };
}

/**
 * `second` applied to the result of `first`, as one rewrite from `first`'s input graph:
 * a new node's origins are followed back through `first` to the nodes they replaced, and
 * stand-ins are followed through both.
 */
export function composeRewrites(first: Rewrite, second: Rewrite): Rewrite {
  const origins: Record<Path, readonly Path[]> = {};
  for (const [node, replaced] of Object.entries(first.origins)) {
    if (second.graph.nodes[node] !== undefined) origins[node] = replaced;
  }
  for (const [node, replaced] of Object.entries(second.origins)) {
    const original: Path[] = [];
    for (const path of replaced) original.push(...(first.origins[path] ?? [path]));
    origins[node] = original;
  }

  const replacedBy: Record<Path, Path> = {};
  for (const [removed, standIn] of Object.entries(first.replacedBy)) {
    const later = followStandIns(second.replacedBy, standIn);
    if (later !== undefined) replacedBy[removed] = later;
  }
  for (const [removed, standIn] of Object.entries(second.replacedBy)) {
    if (!Object.hasOwn(replacedBy, removed)) replacedBy[removed] = standIn;
  }
  return { graph: second.graph, origins, replacedBy };
}

/**
 * Where `path` ends up after a rewrite: itself when the rewrite kept it, else its stand-in
 * (followed until one is still present). Undefined when nothing stands in for it.
 */
export function rewrittenPath(rewrite: Rewrite, path: Path): Path | undefined {
  if (rewrite.graph.nodes[path] !== undefined) return path;
  const standIn = followStandIns(rewrite.replacedBy, path);
  return standIn !== undefined && rewrite.graph.nodes[standIn] !== undefined ? standIn : undefined;
}

/** `path` followed through `replacedBy` while it has an entry; a loop gives undefined. */
function followStandIns(replacedBy: Readonly<Record<Path, Path>>, path: Path): Path | undefined {
  const seen = new Set<Path>();
  let current = path;
  while (Object.hasOwn(replacedBy, current)) {
    if (seen.has(current)) return undefined;
    seen.add(current);
    const next = replacedBy[current];
    if (next === undefined) return undefined;
    current = next;
  }
  return current;
}
