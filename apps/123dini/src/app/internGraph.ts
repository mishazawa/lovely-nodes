// A graph that reaches the cook worker is a structured clone: every node is a new
// object, and the cook cache, keyed on node objects (docs/ARCHITECTURE.md, "Cook"),
// would miss on all of them. `internGraph` gives the worker back the structural
// sharing lovely-nodes has on the main thread: a node equal to the one at the same
// path in the previous graph is that previous object. Pure.
import type { Graph, GraphNode, Path } from "@lovely-nodes/core";

/** `next` with each node that equals the previous graph's node at its path replaced by that node. */
export function internGraph(previous: Graph | undefined, next: Graph): Graph {
  if (previous === undefined) return next;
  const nodes: Record<Path, GraphNode> = {};
  let reused = 0;
  for (const [path, node] of Object.entries(next.nodes)) {
    const before = previous.nodes[path];
    if (before !== undefined && sameValue(before, node)) {
      nodes[path] = before;
      reused++;
    } else {
      nodes[path] = node;
    }
  }
  return reused === 0 ? next : { ...next, nodes };
}

/** Deep equality of plain data: primitives, arrays and plain objects. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const keys = Object.keys(aRecord);
  if (keys.length !== Object.keys(bRecord).length) return false;
  for (const key of keys) {
    if (!Object.hasOwn(bRecord, key) || !sameValue(aRecord[key], bRecord[key])) return false;
  }
  return true;
}
