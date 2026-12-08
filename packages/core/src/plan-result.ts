import type { Command } from "./command.js";
import type { Path } from "./path.js";

/** Why a planner (collapse, extract) produced no commands. Planners never throw. */
export type PlanError =
  /** Collapse of no nodes. */
  | { readonly type: "empty-selection" }
  | { readonly type: "path-not-found"; readonly path: Path }
  /** Collapse of nodes that live in different networks. */
  | { readonly type: "different-networks"; readonly paths: readonly Path[] }
  /** Collapse of a `subnet_input` or `subnet_output`: it only means something in its own subnet. */
  | { readonly type: "boundary-node-selected"; readonly path: Path }
  /** Collapse where `path`, left outside, is fed by the selection and feeds it: the subnet would wire into itself. */
  | { readonly type: "collapse-would-loop"; readonly path: Path }
  /** Extract of a node that is not a subnet. */
  | { readonly type: "not-a-subnet"; readonly path: Path }
  /**
   * The plan would put the block `begin` or `meta` at `path` and its `end` in different
   * networks (ADR 0030).
   */
  | { readonly type: "splits-block"; readonly path: Path; readonly end: Path };

/** A planner's commands, to be applied as one transaction, or why there are none. */
export type PlanResult<Extra> =
  | ({ readonly ok: true; readonly commands: readonly Command[] } & Extra)
  | { readonly ok: false; readonly error: PlanError };

export function planFailed(error: PlanError): { readonly ok: false; readonly error: PlanError } {
  return { ok: false, error };
}
