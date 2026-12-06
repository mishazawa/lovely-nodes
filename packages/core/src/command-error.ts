import type { InputRef, OutputRef } from "./graph.js";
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
  /** A subnet's `inputs` or `outputs` below its minimum. */
  | { readonly type: "parm-out-of-range"; readonly parm: string; readonly value: number; readonly min: number }
  /** A parm set only when the node is created, such as a subnet's `inputs` and `outputs`. */
  | { readonly type: "parm-fixed"; readonly path: Path; readonly parm: string }
  | { readonly type: "port-out-of-range"; readonly path: Path; readonly port: "input" | "output"; readonly index: number }
  | { readonly type: "wire-across-networks"; readonly from: OutputRef; readonly to: InputRef }
  | { readonly type: "wire-loop"; readonly from: OutputRef; readonly to: InputRef }
  | { readonly type: "no-wire"; readonly to: InputRef }
  | { readonly type: "display-cannot-be-cleared"; readonly path: Path };
