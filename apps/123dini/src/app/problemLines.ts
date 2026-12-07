// The problems panel's content as plain data: one line per problem, naming the
// node and, for a snippet problem, where in the snippet. Pure; drawn in main.ts.
import type { CookProblem } from "../cook/index.js";

export type ProblemLine = {
  readonly path: string;
  readonly severity: "error" | "warning";
  /** `2:8 'nope' is not declared`, or the bare message when it has no position. */
  readonly text: string;
};

export function problemLines(problems: readonly CookProblem[]): ProblemLine[] {
  return problems.map((problem) => ({
    path: problem.path,
    severity: problem.severity,
    text:
      problem.range === undefined
        ? problem.message
        : `${problem.range.start.line}:${problem.range.start.column} ${problem.message}`,
  }));
}
