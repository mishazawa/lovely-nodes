// The node types the editor offers and the cook understands: one per operation,
// plus lovely-nodes' core types (subnets, dots). And the way back, from a node's
// type reference to the operation that computes it.
import { coreNodeTypes, createRegistry, type NodeType, type NodeTypeRef, type NodeTypeRegistry } from "@lovely-nodes/core";
import { OPERATIONS, type Operation } from "../operations/index.js";
import { nodeTypeOf, nodeTypeRefOf } from "./nodeType.js";

/** Our node types, in Tab menu order. */
export const geometryNodeTypes: readonly NodeType[] = OPERATIONS.map((operation) => nodeTypeOf(operation.declaration));

/** Every node type of the app: ours and core's. */
export const nodeTypes: NodeTypeRegistry = createRegistry([...geometryNodeTypes, ...coreNodeTypes]);

const operationsByRef: ReadonlyMap<NodeTypeRef, Operation> = new Map(
  OPERATIONS.map((operation) => [nodeTypeRefOf(operation.declaration.name), operation]),
);

/** The operation behind a node type, or undefined (a core type, or one we do not know). */
export function operationOf(ref: NodeTypeRef): Operation | undefined {
  return operationsByRef.get(ref);
}
