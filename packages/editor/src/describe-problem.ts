import type { Path, Problem } from "@lovely-nodes/core";
import type { EditorProblem } from "./adapter-problem.js";

/**
 * An adapter's compile problem for a parm holding an expression it does not evaluate
 * (ADR 0023); the ffmpeg adapter reports it.
 */
export type ExpressionUnsupported = { readonly type: "expression-unsupported"; readonly path: Path; readonly parm: string };

/**
 * A short human sentence for a problem, without the node's name. An adapter's own
 * problem (`AdapterProblem`) is its message, as the adapter wrote it.
 */
export function describeProblem(problem: EditorProblem | ExpressionUnsupported): string {
  switch (problem.type) {
    case "adapter":
      return problem.message;
    case "empty-input":
      return `input ${problem.input} is empty`;
    case "too-few-inputs":
      return `needs at least ${problem.min} inputs, has ${problem.count}`;
    case "port-type-mismatch":
      return `input ${problem.input} gets ${problem.portType}, accepts ${problem.accepts.join(" | ")}`;
    case "port-out-of-range":
      return `no ${problem.port} ${problem.index}`;
    case "unknown-node-type":
      return `unknown node type ${problem.nodeType}`;
    case "undeclared-parm":
      return `undeclared parm ${problem.parm}`;
    case "invalid-menu-token":
      return `${problem.parm}: "${String(problem.value)}" is not a menu item`;
    case "parent-not-subnet":
      return `inside ${problem.parent}, which is not a subnet`;
    case "outside-subnet":
      return "works only inside a subnet";
    case "subnet-port-out-of-range":
      return `${problem.parm} ${String(problem.value)} is not in 1..${problem.count}`;
    case "missing-subnet-output":
      return `output ${problem.output + 1} has no subnet output inside`;
    case "broken-reference":
      return describeBrokenReference(problem);
    case "reference-cycle":
      return describeReferenceCycle(problem);
    case "expression-unsupported":
      return `${problem.parm} holds an expression, which this adapter cannot evaluate`;
  }
}

type BrokenReference = Extract<Problem, { type: "broken-reference" }>;
type ReferenceCycle = Extract<Problem, { type: "reference-cycle" }>;

/** How many other parms of a cycle are named before the rest are counted. */
const CYCLE_NAMES_SHOWN = 3;

function describeBrokenReference({ parm, reference, target, reason }: BrokenReference): string {
  const where = target === null || target === reference ? `(ch ${reference})` : `(ch ${reference}) → ${target}`;
  switch (reason) {
    case "no-node":
      return `${parm}: ${where} names no node`;
    case "no-parm":
      return `${parm}: ${where} names no parm`;
    case "above-root":
      return `${parm}: ${where} climbs above the root`;
  }
}

function describeReferenceCycle({ path, parm, cycle }: ReferenceCycle): string {
  const others = cycle.filter((member) => member.path !== path || member.parm !== parm);
  if (others.length === 0) return `${parm} references itself`;
  const names = others.slice(0, CYCLE_NAMES_SHOWN).map((member) => (member.path === path ? member.parm : `${member.path}/${member.parm}`));
  const rest = others.length - names.length;
  return `${parm} is in a reference cycle with ${names.join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
}
