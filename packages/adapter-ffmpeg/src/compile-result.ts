import type { NodeTypeRef, Path, Problem } from "@lovely-nodes/core";

/** Why a compile failed: a core `validate` problem upstream of the target, or one of the compiler's own. */
export type CompileProblem =
  | Problem
  | { readonly type: "no-target" }
  | { readonly type: "path-not-found"; readonly path: Path }
  | { readonly type: "loop"; readonly path: Path }
  | { readonly type: "no-emitter"; readonly path: Path; readonly nodeType: NodeTypeRef }
  /**
   * A target that gives the command nothing to map: a bypassed target that forwards
   * nothing (a bypassed source, or an empty input 0), or an output with no input wired.
   */
  | { readonly type: "nothing-to-compile"; readonly path: Path }
  /** A file writer that is not the target; it has no output to feed anything with. */
  | { readonly type: "misplaced-output"; readonly path: Path };

export type CompileResult =
  | { readonly ok: true; readonly args: readonly string[] }
  | { readonly ok: false; readonly problems: readonly CompileProblem[] };
