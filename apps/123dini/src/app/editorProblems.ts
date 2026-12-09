// The cook's problems as lovely-nodes adapter problems (its ADR 0024), which the
// network view marks on the node and the Parameter panel on the parm. Pure; main.ts
// hands the whole list to `editorStore.setProblems` after every cook.
import type { AdapterProblem } from "@lovely-nodes/editor";
import type { CookProblem } from "../cook/index.js";

/**
 * The parm a problem with a source range is about. Only a wrangle's snippet
 * reports ranges (a parm expression's problems have none), and its parm is `snippet`.
 */
export const SNIPPET_PARM = "snippet";

export function editorProblems(problems: readonly CookProblem[]): AdapterProblem[] {
  return problems.map((problem) =>
    problem.range === undefined
      ? { type: "adapter", path: problem.path, severity: problem.severity, message: problem.message }
      : {
          type: "adapter",
          path: problem.path,
          severity: problem.severity,
          message: `${problem.range.start.line}:${problem.range.start.column} ${problem.message}`,
          parm: SNIPPET_PARM,
        },
  );
}
