import type { Graph, GraphNode, Path } from "@lovely-nodes/core";

export type UpstreamResult =
  | { readonly ok: true; readonly graph: Graph }
  | { readonly ok: false; readonly loop: Path };

/**
 * The target, every node wired into it directly or further up (bypassed or not), and
 * the wires between them. Problems in other branches stay out of it. Reports the first
 * node found on a loop instead of walking forever.
 */
export function upstreamSubgraph(graph: Graph, target: Path): UpstreamResult {
  const nodes: Record<Path, GraphNode> = {};
  const onStack = new Set<Path>();

  function visit(path: Path): Path | undefined {
    if (onStack.has(path)) return path;
    const node = graph.nodes[path];
    if (node === undefined || Object.hasOwn(nodes, path)) return undefined;
    onStack.add(path);
    for (const wire of graph.wires) {
      if (wire.to.node !== path) continue;
      const loop = visit(wire.from.node);
      if (loop !== undefined) return loop;
    }
    onStack.delete(path);
    nodes[path] = node;
    return undefined;
  }

  const loop = visit(target);
  if (loop !== undefined) return { ok: false, loop };
  const wires = graph.wires.filter((wire) => Object.hasOwn(nodes, wire.to.node));
  return { ok: true, graph: { nodes, wires } };
}
