import type { Graph, GraphNode, ParmValue, Wire } from "../graph.js";
import type { NodeType } from "../node-type.js";
import { compareWires } from "../wires.js";

// Block node types for tests (ADR 0030), shaped as an adapter would register them.

export const BEGIN = "test::block_begin::v1";
export const END = "test::block_end::v1";
export const META = "test::block_meta::v1";
export const VIDEO = "test::video::v1";
export const FILTER = "test::vfilter::v1";

export const blockTypes: readonly NodeType[] = [
  {
    type: BEGIN,
    inputs: [{ accepts: ["*"] }],
    outputs: [{ type: "*" }],
    parms: [{ name: "block", type: "node", default: "" }],
    block: { role: "begin", link: "block" },
  },
  {
    type: END,
    inputs: [{ accepts: ["*"] }],
    outputs: [{ type: "*" }],
    parms: [{ name: "iterations", type: "int", default: 1 }],
    block: { role: "end" },
  },
  {
    type: META,
    inputs: [],
    outputs: [{ type: "number" }],
    parms: [{ name: "block", type: "node", default: "" }],
    block: { role: "meta", link: "block" },
  },
  { type: VIDEO, inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: FILTER, inputs: [{ accepts: ["video"] }, { accepts: ["number"] }], minInputs: 1, outputs: [{ type: "video" }], parms: [] },
];

export function blockNode(type: string, parms: Record<string, ParmValue> = {}): GraphNode {
  const defaults: Record<string, ParmValue> = type === BEGIN || type === META ? { block: "" } : type === END ? { iterations: 1 } : {};
  return { type, parms: { ...defaults, ...parms }, flags: {} };
}

export function blockWire(from: string, to: string, input = 0, output = 0): Wire {
  return { from: { node: from, output }, to: { node: to, input } };
}

/** A graph of `nodes` and `wires`, the wires sorted as a graph keeps them. */
export function blockGraph(nodes: Record<string, GraphNode>, wires: readonly Wire[] = []): Graph {
  return { nodes, wires: [...wires].sort(compareWires) };
}
