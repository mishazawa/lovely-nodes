import { coreNodeTypes, createRegistry, type Graph, type GraphNode, type NodeTypeRegistry, type ParmValue, type Wire } from "@lovely-nodes/core";

// Block node types for editor tests (ADR 0030), shaped as an adapter would register them.

export const BEGIN = "test::block_begin::v1";
export const END = "test::block_end::v1";
export const META = "test::block_meta::v1";
export const SOURCE = "test::source::v1";
export const FILTER = "test::filter::v1";

/** The block types, a source and a filter, and core's subnet types. */
export const blockTypes: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  {
    type: BEGIN,
    label: "Block Begin",
    inputs: [{ accepts: ["*"] }],
    outputs: [{ type: "*" }],
    parms: [{ name: "block", label: "Block Path", type: "node", default: "" }],
    block: { role: "begin", link: "block" },
  },
  {
    type: END,
    label: "Block End",
    inputs: [{ accepts: ["*"] }],
    outputs: [{ type: "*" }],
    parms: [{ name: "iterations", type: "int", default: 1 }],
    block: { role: "end" },
  },
  {
    type: META,
    label: "Block Meta",
    inputs: [],
    outputs: [{ type: "number" }],
    parms: [{ name: "block", type: "node", default: "" }],
    block: { role: "meta", link: "block" },
  },
  { type: SOURCE, label: "Source", inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: FILTER, label: "Filter", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
]);

export function subnetNode(): GraphNode {
  return { type: "core::subnet::v1", parms: { inputs: 4, outputs: 1 }, flags: {} };
}

export function blockNode(type: string, parms: Record<string, ParmValue> = {}, flags: GraphNode["flags"] = {}): GraphNode {
  const defaults: Record<string, ParmValue> = type === BEGIN || type === META ? { block: "" } : type === END ? { iterations: 1 } : {};
  return { type, parms: { ...defaults, ...parms }, flags };
}

function wire(from: string, to: string): Wire {
  return { from: { node: from, output: 0 }, to: { node: to, input: 0 } };
}

/**
 * `/src → /begin1 → /blur1 → /end1 → /out`, `begin1` linked to `end1`, `/out` displayed;
 * `/other` loose beside it.
 */
export function blockGraph(): Graph {
  return {
    nodes: {
      "/src": blockNode(SOURCE),
      "/begin1": blockNode(BEGIN, { block: "../end1" }),
      "/blur1": blockNode(FILTER),
      "/end1": blockNode(END),
      "/out": blockNode(FILTER, {}, { display: true }),
      "/other": blockNode(SOURCE),
    },
    // Sorted by the `to` end, as a graph keeps them.
    wires: [wire("/src", "/begin1"), wire("/begin1", "/blur1"), wire("/blur1", "/end1"), wire("/end1", "/out")],
  };
}
