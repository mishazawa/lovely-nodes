import {
  MIN_SUBNET_INPUTS,
  MIN_SUBNET_OUTPUTS,
  SUBNET_TYPE,
  coreNodeTypes,
  createRegistry,
  type GraphNode,
  type NodeTypeRegistry,
} from "@lovely-nodes/core";
import { types } from "./fixtures.js";

/** The test types plus core's subnet types. */
export const subnetTypes: NodeTypeRegistry = createRegistry([...Object.values(types), ...coreNodeTypes]);

/** A `core::subnet::v1` node with the minimum ports. */
export function subnet(flags: GraphNode["flags"] = {}): GraphNode {
  return { type: SUBNET_TYPE, parms: { inputs: MIN_SUBNET_INPUTS, outputs: MIN_SUBNET_OUTPUTS }, flags };
}
