import { isExpression, type Graph } from "@lovely-nodes/core";
import type { CompileProblem } from "./compile-result.js";

/**
 * One `expression-unsupported` problem for every parm holding an expression, ordered by
 * node path and then parm name. The ffmpeg adapter evaluates no expressions and
 * substitutes nothing for them (ADR 0023), so the compile of a graph holding one fails.
 */
export function unsupportedExpressions(graph: Graph): CompileProblem[] {
  const problems: CompileProblem[] = [];
  for (const path of Object.keys(graph.nodes).sort()) {
    const node = graph.nodes[path];
    if (node === undefined) continue;
    for (const parm of Object.keys(node.parms).sort()) {
      if (isExpression(node.parms[parm])) problems.push({ type: "expression-unsupported", path, parm });
    }
  }
  return problems;
}
