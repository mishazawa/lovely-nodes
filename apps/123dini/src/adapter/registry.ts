// The node types the editor offers and the cook understands: one per operation,
// plus lovely-nodes' core types (subnets, dots). And the way back, from a node's
// type reference to its declaration (main thread) or its operation (the cook).
//
// Node types and `declarationOf` read DECLARATIONS only, and `operationOf` builds its
// map on first use, so a bundle that never calls `operationOf` (the main thread) leaves
// out the operations' run functions and the snippet compiler (ADR 0024).
import { coreNodeTypes, createRegistry, type NodeType, type NodeTypeRef, type NodeTypeRegistry } from "@lovely-nodes/core";
import { DECLARATIONS, OPERATIONS, type Operation, type OperationDeclaration } from "../operations/index.js";
import { nodeTypeOf, nodeTypeRefOf } from "./nodeType.js";

/** Our node types, in Tab menu order. */
export const geometryNodeTypes: readonly NodeType[] = DECLARATIONS.map((declaration) => nodeTypeOf(declaration));

/** Every node type of the app: ours and core's. */
export const nodeTypes: NodeTypeRegistry = createRegistry([...geometryNodeTypes, ...coreNodeTypes]);

const declarationsByRef: ReadonlyMap<NodeTypeRef, OperationDeclaration> = new Map(
  DECLARATIONS.map((declaration) => [nodeTypeRefOf(declaration.name), declaration]),
);

/** The declaration behind a node type, or undefined (a core type, or one we do not know). */
export function declarationOf(ref: NodeTypeRef): OperationDeclaration | undefined {
  return declarationsByRef.get(ref);
}

let operationsByRef: ReadonlyMap<NodeTypeRef, Operation> | undefined;

/** The operation behind a node type, or undefined (a core type, or one we do not know). */
export function operationOf(ref: NodeTypeRef): Operation | undefined {
  operationsByRef ??= new Map(OPERATIONS.map((operation) => [nodeTypeRefOf(operation.declaration.name), operation]));
  return operationsByRef.get(ref);
}
