// What the cook needs from the adapter: the operation behind a node type.
import type { NodeTypeRef } from "@lovely-nodes/core";
import type { Operation } from "../operations/index.js";

export type OperationLookup = (ref: NodeTypeRef) => Operation | undefined;
