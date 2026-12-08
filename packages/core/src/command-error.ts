import type { FlagName, InputRef, OutputRef, Wire } from "./graph.js";
import type { NodeTypeRef, ParmKind } from "./node-type.js";
import type { Path } from "./path.js";

/** Why a command was refused. Commands never throw. */
export type CommandError =
  | { readonly type: "path-not-found"; readonly path: Path }
  | { readonly type: "parent-not-network"; readonly path: Path }
  | { readonly type: "unknown-node-type"; readonly nodeType: NodeTypeRef }
  | { readonly type: "malformed-name"; readonly name: string }
  | { readonly type: "undeclared-parm"; readonly nodeType: NodeTypeRef; readonly parm: string }
  | { readonly type: "wrong-parm-kind"; readonly parm: string; readonly expected: ParmKind }
  /**
   * A plain number past a locked end of the parm's range (ADR 0035): `min` and `max`
   * are the locked ends, absent when soft. Also a subnet's `inputs` or `outputs`
   * below its minimum and a negative multiparm count.
   */
  | { readonly type: "parm-out-of-range"; readonly parm: string; readonly value: number; readonly min?: number; readonly max?: number }
  /** A button parm (ADR 0026): it holds no value, so neither `node/create` nor `parm/set` gives it one. */
  | { readonly type: "parm-is-button"; readonly parm: string }
  /** A parm set only when the node is created, such as a subnet's `inputs` and `outputs`. */
  | { readonly type: "parm-fixed"; readonly path: Path; readonly parm: string }
  /** `multiparm/insert` or `multiparm/remove` on a parm that is no multiparm of the node's type. */
  | { readonly type: "not-a-multiparm"; readonly path: Path; readonly parm: string }
  /** An instance number outside 1 to count (to count + 1 for an insert). */
  | { readonly type: "instance-out-of-range"; readonly path: Path; readonly parm: string; readonly index: number; readonly count: number }
  | { readonly type: "port-out-of-range"; readonly path: Path; readonly port: "input" | "output"; readonly index: number }
  | { readonly type: "wire-across-networks"; readonly from: OutputRef; readonly to: InputRef }
  | { readonly type: "wire-loop"; readonly from: OutputRef; readonly to: InputRef }
  | { readonly type: "no-wire"; readonly to: InputRef }
  | { readonly type: "display-cannot-be-cleared"; readonly path: Path }
  /** A dot never carries a flag (ADR 0015): `flag/set` on one, or `node/create` of one with a flag. */
  | { readonly type: "flag-on-dot"; readonly path: Path; readonly flag: FlagName }
  /** `node/reparent` into the node itself or one of its descendants. */
  | { readonly type: "reparent-into-own-subtree"; readonly path: Path; readonly parent: Path }
  /** `node/reparent` of a node wired to nodes that would stay behind; `wires` are those wires. */
  | { readonly type: "reparent-with-outside-wires"; readonly path: Path; readonly wires: readonly Wire[] };
