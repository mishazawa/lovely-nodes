import type { InputRef, OutputRef, ParmValue } from "./graph.js";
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
};

export type NodeDelete = {
  readonly type: "node/delete";
  readonly path: Path;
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

/** The only way to change a graph. Closed under inversion. */
export type Command = NodeCreate | NodeDelete | WireConnect | WireDisconnect;

