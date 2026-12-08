import type { CompileResult } from "@lovely-nodes/adapter-ffmpeg";
import type { AdapterProblem } from "@lovely-nodes/editor";
import { compileProblemText, compileWarningText } from "./describe.js";

/**
 * What the compile found that `validate` cannot know, as problems the editor
 * shows on the nodes (`editorStore.setProblems`): the compiler's own problems
 * about a node as errors (a concat size mismatch, an expression it does not
 * evaluate, …) and its warnings as warnings. `validate`'s problems are left
 * out: the editor shows those itself.
 */
export function adapterProblemsOf(result: CompileResult): AdapterProblem[] {
  if (result.ok) {
    return result.warnings.map((warning) => ({
      type: "adapter",
      path: warning.path,
      severity: "warning",
      message: compileWarningText(warning),
    }));
  }
  const problems: AdapterProblem[] = [];
  for (const problem of result.problems) {
    switch (problem.type) {
      case "expression-unsupported":
      case "block-iterations":
        problems.push({ type: "adapter", path: problem.path, severity: "error", message: compileProblemText(problem), parm: problem.parm });
        break;
      case "loop":
      case "no-emitter":
      case "nothing-to-compile":
      case "misplaced-output":
      case "stream-mismatch":
      case "block-tap-without-iterations":
      case "blocks-overlap":
        problems.push({ type: "adapter", path: problem.path, severity: "error", message: compileProblemText(problem) });
        break;
      default:
        // `validate`'s problems, and the ones about no node (no target, a missing path, a runaway pass).
        break;
    }
  }
  return problems;
}
