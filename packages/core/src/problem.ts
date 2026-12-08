import type { OutputRef, ParmValue } from "./graph.js";
import type { NodeTypeRef, PortType } from "./node-type.js";
import type { Path } from "./path.js";
import type { ParmAddress } from "./reference-cycles.js";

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
  /** A plain number past a locked end of the parm's range (ADR 0035), loaded from a file; `min` and `max` are the locked ends. */
  | {
      readonly type: "parm-out-of-range";
      readonly path: Path;
      readonly parm: string;
      readonly value: number;
      readonly min?: number;
      readonly max?: number;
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
  | { readonly type: "missing-subnet-output"; readonly path: Path; readonly output: number }
  /**
   * A parm reference in the expression of `parm` that leads nowhere (ADR 0023), one per
   * reference: `reference` is its path as written, `target` the absolute parm path it
   * resolves to (`/net/box1/sizey`), null when it climbs above the root.
   */
  | {
      readonly type: "broken-reference";
      readonly path: Path;
      readonly parm: string;
      readonly reference: string;
      readonly target: string | null;
      readonly reason: "no-node" | "no-parm" | "above-root";
    }
  /** `parm` is in a parm-to-parm reference cycle, a self-reference included (`referenceCycles`). */
  | { readonly type: "reference-cycle"; readonly path: Path; readonly parm: string; readonly cycle: readonly ParmAddress[] }
  /**
   * A `node` parm whose non-empty plain path names no node (ADR 0030): `value` is the path
   * as written, `target` the absolute node path it resolves to, null above the root.
   */
  | {
      readonly type: "broken-node-path";
      readonly path: Path;
      readonly parm: string;
      readonly value: string;
      readonly target: Path | null;
      readonly reason: "above-root" | "no-node";
    }
  /**
   * A block `begin` or `meta` whose link parm `parm` does not name an `end` of its own
   * network (ADR 0030): an expression, empty, naming no node (or climbing above the
   * root), naming a node that is not an end, or one in another network. `target` is the
   * absolute path the link resolves to, null for an expression, an empty link or one
   * above the root.
   */
  | {
      readonly type: "block-link";
      readonly path: Path;
      readonly parm: string;
      readonly target: Path | null;
      readonly reason: BlockLinkProblem;
    }
  /** A block `end` that no `begin` of its network names, or several do (`count`). */
  | { readonly type: "block-begin-count"; readonly path: Path; readonly count: number }
  /** A block `begin` that does not reach its `end` along wires (a `meta` may: ADR 0030). */
  | { readonly type: "block-order"; readonly path: Path; readonly end: Path };

/** Why a block link names no `end` of its own network (`block-link`). */
export type BlockLinkProblem = "expression" | "empty" | "no-node" | "not-end" | "other-network";
