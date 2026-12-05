import { effectiveSource, getNodeType, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";

/**
 * The nodes that really produce `last`'s result, sources first, ending with `last`.
 * Bypassed nodes are followed through (core's `effectiveSource`) and left out. Inputs
 * are visited in index order, so the order is deterministic. Assumes no loops.
 */
export function emissionOrder(graph: Graph, types: NodeTypeRegistry, last: Path): Path[] {
  const order: Path[] = [];
  const seen = new Set<Path>();

  function visit(path: Path): void {
    if (seen.has(path)) return;
    seen.add(path);
    const node = graph.nodes[path];
    const inputCount = node === undefined ? 0 : (getNodeType(types, node.type)?.inputs.length ?? 0);
    for (let input = 0; input < inputCount; input++) {
      const source = effectiveSource(graph, { node: path, input });
      if (source !== undefined) visit(source.node);
    }
    order.push(path);
  }

  visit(last);
  return order;
}
