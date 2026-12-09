// The problems panel's content as plain data: one line per problem, naming the
// node and, for a snippet problem, where in the snippet. Pure; drawn in problemsView.ts.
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

/** The status line under the network view: how many problems, the first of the worst, and what was printed. */
export type StatusSummary = {
  readonly severity: "error" | "warning" | "none";
  readonly text: string;
};

/** Scene notices count as problems of the scene; `printed` is how many `printf` lines the cook logged. */
export function statusSummary(lines: readonly ProblemLine[], notices: readonly { readonly severity: "error" | "warning"; readonly text: string }[], printed: number): StatusSummary {
  const all = [...notices.map((notice) => ({ path: "scene", severity: notice.severity, text: notice.text })), ...lines];
  const errors = all.filter((line) => line.severity === "error");
  const warnings = all.filter((line) => line.severity === "warning");
  const parts: string[] = [];
  if (all.length === 0) parts.push("No problems");
  else {
    const counts = [plural(errors.length, "error"), plural(warnings.length, "warning")].filter((count) => count !== "");
    const first = errors[0] ?? warnings[0];
    parts.push(counts.join(", "));
    if (first !== undefined) parts.push(`${first.path}: ${first.text}`);
  }
  if (printed > 0) parts.push(`${plural(printed, "line")} printed`);
  return { severity: errors.length > 0 ? "error" : warnings.length > 0 ? "warning" : "none", text: parts.join(" · ") };
}

function plural(count: number, word: string): string {
  if (count === 0) return "";
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
