import { effectiveSource, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import { inputCountOf } from "./input-count.js";

/**
 * The nodes that really produce the results of `lasts`, sources first: everything `lasts[0]`
 * needs, then `lasts[0]`, then what `lasts[1]` still needs, and so on. Each node appears
 * once. Bypassed nodes are followed through (core's `effectiveSource`) and left out.
 * Inputs, multi-input wires included, are visited in index order, so the order is deterministic. Assumes no loops.
 */
export function emissionOrder(graph: Graph, types: NodeTypeRegistry, lasts: readonly Path[]): Path[] {
  const order: Path[] = [];
  const seen = new Set<Path>();

  function visit(path: Path): void {
    if (seen.has(path)) return;
    seen.add(path);
    const inputCount = inputCountOf(graph, types, path);
    for (let input = 0; input < inputCount; input++) {
      const source = effectiveSource(graph, { node: path, input });
      if (source !== undefined) visit(source.node);
    }
    order.push(path);
  }

  for (const last of lasts) visit(last);
  return order;
}
