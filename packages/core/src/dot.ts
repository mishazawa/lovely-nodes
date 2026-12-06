import type { GraphNode } from "./graph.js";
import type { NodeType, NodeTypeRef } from "./node-type.js";

/**
 * A node that passes its input through unchanged so one source can fan out from a
 * convenient spot (ADR 0015). It never carries the display or bypass flag and never
 * appears in compiled output.
 */
export const DOT_TYPE: NodeTypeRef = "core::dot::v1";

export const dotNodeType: NodeType = {
  type: DOT_TYPE,
  label: "Dot",
  description: "A small point a wire passes through, to route wires tidily. It passes on whatever reaches it unchanged.",
  aliases: ["elbow", "reroute"],
  inputs: [{ accepts: ["*"] }],
  outputs: [{ type: "*" }],
  // Like a bypassed node, it passes on what it gets: an empty input is reported by its consumers.
  minInputs: 0,
  parms: [],
};

export function isDot(node: Pick<GraphNode, "type"> | undefined): boolean {
  return node?.type === DOT_TYPE;
}
