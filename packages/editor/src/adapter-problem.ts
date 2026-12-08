import type { Path, Problem } from "@lovely-nodes/core";

/**
 * A problem only the host knows (ADR 0024): what its adapter found while cooking or
 * compiling, such as a snippet that does not compile or a missing input file. The host
 * hands the whole list to `editorStore.setProblems`; the editor shows them on the node
 * at `path` together with `validate`'s. They are not part of the graph: never saved,
 * never undone, and not moved when a node is renamed.
 */
export type AdapterProblem = {
  readonly type: "adapter";
  readonly path: Path;
  readonly severity: ProblemSeverity;
  /** Written by the adapter and shown as it is. */
  readonly message: string;
  /** The parm the problem is about, which the Parameter panel then marks. */
  readonly parm?: string;
};

/** An error marks the node red, a warning yellow; every problem of `validate` is an error. */
export type ProblemSeverity = "error" | "warning";

/** What the editor shows on a node: `validate`'s problems and the host's. */
export type EditorProblem = Problem | AdapterProblem;

export function severityOf(problem: EditorProblem): ProblemSeverity {
  return problem.type === "adapter" ? problem.severity : "error";
}

/** `error` when any of `problems` is one, else `warning`; null for none. */
export function worstSeverity(problems: readonly EditorProblem[]): ProblemSeverity | null {
  let worst: ProblemSeverity | null = null;
  for (const problem of problems) {
    if (severityOf(problem) === "error") return "error";
    worst = "warning";
  }
  return worst;
}

/** The same problems in the same order, field by field. */
export function sameAdapterProblems(a: readonly AdapterProblem[], b: readonly AdapterProblem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    const one = a[index];
    const other = b[index];
    if (one === undefined || other === undefined) return false;
    if (one === other) continue;
    if (one.path !== other.path || one.severity !== other.severity || one.message !== other.message || one.parm !== other.parm) return false;
  }
  return true;
}
