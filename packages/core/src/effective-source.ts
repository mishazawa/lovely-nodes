import type { Graph, InputRef, OutputRef } from "./graph.js";
import type { Path } from "./path.js";
import { wireInto } from "./wires.js";

/**
 * The output that really feeds `to` once bypassed nodes are followed: a bypassed
 * node forwards whatever reaches its input 0, whichever of its outputs is read.
 * Undefined when the input is unwired or a bypassed node on the way has an empty
 * input 0 (or the bypassed nodes form a loop).
 */
export function effectiveSource(graph: Graph, to: InputRef): OutputRef | undefined {
  const visited = new Set<Path>();
  let wire = wireInto(graph.wires, to);
  while (wire !== undefined) {
    const source = graph.nodes[wire.from.node];
    if (source === undefined || source.flags.bypass !== true) return wire.from;
    if (visited.has(wire.from.node)) return undefined;
    visited.add(wire.from.node);
    wire = wireInto(graph.wires, { node: wire.from.node, input: 0 });
  }
  return undefined;
}
