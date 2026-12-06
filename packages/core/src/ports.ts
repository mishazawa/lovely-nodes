import type { GraphNode } from "./graph.js";
import { getNodeType, type NodeType, type NodeTypeRegistry } from "./node-type.js";
import { isSubnet, subnetPorts } from "./subnet.js";

/**
 * A node's ports: fixed inputs, at most one multi-input after them, and outputs, with
 * the same meaning as on `NodeType`. Ask `portsOf` for them rather than the type: a
 * node's ports may depend on the node itself (ADR 0014).
 */
export type NodePorts = Pick<NodeType, "inputs" | "multiInput" | "outputs" | "minInputs">;

/**
 * The ports of `node`, or undefined when its type is unknown (a subnet's type must be
 * registered too). A subnet's come from its `inputs` and `outputs` parms, their defaults
 * when the parms are missing; every other node's are what its type declares.
 */
export function portsOf(node: Pick<GraphNode, "type" | "parms">, types: NodeTypeRegistry): NodePorts | undefined {
  const nodeType = getNodeType(types, node.type);
  if (nodeType === undefined) return undefined;
  if (isSubnet(node)) return subnetPorts(node.parms);
  return nodeType;
}
