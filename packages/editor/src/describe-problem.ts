import { nameOf, type Path, type Problem } from "@lovely-nodes/core";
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
    case "parm-out-of-range":
      return describeOutOfRange(problem);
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
    case "broken-node-path":
      return problem.reason === "above-root"
        ? `${problem.parm}: ${problem.value} climbs above the root`
        : `${problem.parm}: ${problem.value} names no node`;
    case "block-link":
      return describeBlockLink(problem);
    case "block-begin-count":
      return problem.count === 0 ? "no block begin names this block end" : `${problem.count} block begins name this block end`;
    case "block-order":
      return `does not reach its block end ${nameOf(problem.end)} along wires`;
  }
}

type OutOfRange = Extract<Problem, { type: "parm-out-of-range" }>;

/** `count: -1 is below 0` or `mix: 2 is above 1`: the locked end the value passes (ADR 0035). */
function describeOutOfRange(problem: OutOfRange): string {
  if (problem.min !== undefined && problem.value < problem.min) return `${problem.parm}: ${problem.value} is below ${problem.min}`;
  return `${problem.parm}: ${problem.value} is above ${problem.max ?? problem.value}`;
}

type BlockLink = Extract<Problem, { type: "block-link" }>;

function describeBlockLink({ parm, target, reason }: BlockLink): string {
  switch (reason) {
    case "expression":
      return `${parm}: a block link must be a path, not an expression`;
    case "empty":
      return `${parm}: names no block end`;
    case "no-node":
      return target === null ? `${parm}: climbs above the root` : `${parm}: ${target} names no node`;
    case "not-end":
      return `${parm}: ${target ?? ""} is not a block end`;
    case "other-network":
      return `${parm}: block end ${target ?? ""} is in another network`;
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
