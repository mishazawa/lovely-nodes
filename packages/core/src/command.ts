import type { FlagName, Flags, InputRef, OutputRef, ParmValue } from "./graph.js";
import type { NodeTypeRef } from "./node-type.js";
import type { Path } from "./path.js";

export type NodeCreate = {
  readonly type: "node/create";
  readonly nodeType: NodeTypeRef;
  /** Network path the node goes into. */
  readonly parent: Path;
  /** Auto-named from the type when absent; suffixed when taken. */
  readonly name?: string;
  /** Overrides for the type's defaults. */
  readonly parms?: Readonly<Record<string, ParmValue>>;
  /** Flags the node starts with; `display` takes the display flag from its siblings. */
  readonly flags?: Flags;
};

export type NodeDelete = {
  readonly type: "node/delete";
  readonly path: Path;
};

export type NodeRename = {
  readonly type: "node/rename";
  readonly path: Path;
  /** Suffixed when a sibling already has it. */
  readonly name: string;
};

/**
 * Moves a node and its subtree into another network (the root or a subnet).
 * Refused while the node has wires to nodes outside the moved subtree.
 */
export type NodeReparent = {
  readonly type: "node/reparent";
  readonly path: Path;
  /** The network it moves into: `/` or a subnet outside the moved subtree. */
  readonly parent: Path;
  /** Keeps the node's name when absent; suffixed when a node in `parent` already has it. */
  readonly name?: string;
};

export type WireConnect = {
  readonly type: "wire/connect";
  readonly from: OutputRef;
  readonly to: InputRef;
};

export type WireDisconnect = {
  readonly type: "wire/disconnect";
  readonly to: InputRef;
};

/**
 * Moves the wire at multi-input position `from` to position `to`; the wires between
 * shift by one. Both are flat input indices of wires already in the multi-input.
 */
export type WireReorder = {
  readonly type: "wire/reorder";
  readonly node: Path;
  readonly from: number;
  readonly to: number;
};

export type ParmSet = {
  readonly type: "parm/set";
  readonly path: Path;
  readonly parm: string;
  readonly value: ParmValue;
};

/**
 * Inserts an instance of the multiparm `parm` of the node at `path` before
 * instance `index` (1 to count + 1), with defaults; the instances from `index` on
 * move one number up, and references to their parms follow (ADR 0029).
 */
export type MultiparmInsert = {
  readonly type: "multiparm/insert";
  readonly path: Path;
  readonly parm: string;
  readonly index: number;
};

/**
 * Removes instance `index` (1 to count) of the multiparm `parm` of the node at
 * `path`; the instances after it move one number down, and references to their
 * parms follow (ADR 0029).
 */
export type MultiparmRemove = {
  readonly type: "multiparm/remove";
  readonly path: Path;
  readonly parm: string;
  readonly index: number;
};

export type FlagSet = {
  readonly type: "flag/set";
  readonly path: Path;
  readonly flag: FlagName;
  /** `display: false` is refused: display moves by setting it on another node. */
  readonly value: boolean;
};

/** The only way to change a graph. Closed under inversion. */
export type Command =
  | NodeCreate
  | NodeDelete
  | NodeRename
  | NodeReparent
  | WireConnect
  | WireDisconnect
  | WireReorder
  | ParmSet
  | MultiparmInsert
  | MultiparmRemove
  | FlagSet;

