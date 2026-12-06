import type { OutputRef, ParmValue } from "./graph.js";
import type { NodeTypeRef, PortType } from "./node-type.js";
import type { Path } from "./path.js";

/**
 * Something wrong with a graph, reported against the node at `path`. A graph with
 * problems still loads and edits; a compile fails on problems upstream of its target.
 */
export type Problem =
  | { readonly type: "unknown-node-type"; readonly path: Path; readonly nodeType: NodeTypeRef }
  | { readonly type: "undeclared-parm"; readonly path: Path; readonly parm: string }
  | {
      readonly type: "invalid-menu-token";
      readonly path: Path;
      readonly parm: string;
      readonly value: ParmValue;
      readonly menuItems: readonly string[];
    }
  | { readonly type: "empty-input"; readonly path: Path; readonly input: number }
  /** The multi-input has fewer wires receiving something than its `min`. */
  | { readonly type: "too-few-inputs"; readonly path: Path; readonly min: number; readonly count: number }
  | {
      readonly type: "port-type-mismatch";
      readonly path: Path;
      readonly input: number;
      readonly from: OutputRef;
      readonly portType: PortType;
      readonly accepts: readonly PortType[];
    }
  | { readonly type: "port-out-of-range"; readonly path: Path; readonly port: "input" | "output"; readonly index: number }
  | { readonly type: "bypass-type-mismatch"; readonly path: Path; readonly inputType: PortType; readonly outputType: PortType }
  /** The node's parent is a node that is not a subnet, so it has no network to live in. */
  | { readonly type: "parent-not-subnet"; readonly path: Path; readonly parent: Path }
  /** A `subnet_input` or `subnet_output` in the root network. */
  | { readonly type: "outside-subnet"; readonly path: Path }
  /** A `subnet_input`'s `input` or a `subnet_output`'s `output` not in 1..count of its subnet. */
  | {
      readonly type: "subnet-port-out-of-range";
      readonly path: Path;
      readonly parm: "input" | "output";
      readonly value: ParmValue | null;
      readonly count: number;
    }
  /** Something consumes subnet output `output` (0-based) but no `subnet_output` stands for it. */
  | { readonly type: "missing-subnet-output"; readonly path: Path; readonly output: number };
