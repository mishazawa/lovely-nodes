// Test-only: small graphs for chain finding, replacement and rewrite passes.
import type { Graph, GraphNode, Wire } from "../graph.js";
import { compareWires } from "../wires.js";

export function node(type: string, options: { bypass?: boolean } = {}): GraphNode {
  return { type, parms: {}, flags: options.bypass === true ? { bypass: true } : {} };
}

export function wire(from: string, to: string, input = 0, output = 0): Wire {
  return { from: { node: from, output }, to: { node: to, input } };
}

/** A graph from nodes and wires, with the wires sorted as a graph keeps them. */
export function graphOf(nodes: Readonly<Record<string, GraphNode>>, wires: readonly Wire[]): Graph {
  return { nodes, wires: [...wires].sort(compareWires) };
}

/** `src → f1 → f2 → … → fN`, the `f` nodes of type `fold`. */
export function linear(count: number): Graph {
  const nodes: Record<string, GraphNode> = { "/src": node("src") };
  const wires: Wire[] = [];
  let previous = "/src";
  for (let i = 1; i <= count; i++) {
    const path = `/f${String(i)}`;
    nodes[path] = node("fold");
    wires.push(wire(previous, path));
    previous = path;
  }
  return graphOf(nodes, wires);
}

/** Whether the node has the `fold` type, whatever its flags. */
export const isFold = (graphNode: GraphNode): boolean => graphNode.type === "fold";
