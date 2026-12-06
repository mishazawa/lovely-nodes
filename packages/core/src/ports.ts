import type { GraphNode } from "./graph.js";
import { getNodeType, type NodeType, type NodeTypeRegistry } from "./node-type.js";

/**
 * A node's ports: fixed inputs, at most one multi-input after them, and outputs, with
 * the same meaning as on `NodeType`. Ask `portsOf` for them rather than the type: a
 * node's ports may depend on the node itself (ADR 0014).
 */
export type NodePorts = Pick<NodeType, "inputs" | "multiInput" | "outputs" | "minInputs">;

/**
 * The ports of `node`, or undefined when its type is unknown. Every type declares its
 * ports today, so this is what the type declares.
 */
export function portsOf(node: Pick<GraphNode, "type" | "parms">, types: NodeTypeRegistry): NodePorts | undefined {
  return getNodeType(types, node.type);
}
