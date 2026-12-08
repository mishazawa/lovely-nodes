// Parm values as operations take them, parm expressions evaluated (ADR 0002,
// "ch() and parm expressions"; lovely-nodes ADR 0023).
//
// A stored value is plain, or an expression `{ expr }`. An expression's text has
// each `(ch path)` replaced (lovely-nodes' `substituteReferences`) by the value of
// the parm it points at, written as a literal of the snippet language, then is
// evaluated by `evaluateExpression` and converted to the holding parm's kind.
//
// - The referenced parm is evaluated the same way first (it may be an expression
//   too), converted to its own kind. A parm a node does not hold takes its
//   declaration's default.
// - A number goes in as a float, a toggle as 0.0 or 1.0, as Houdini's `ch()`
//   gives a float; a string or a menu token as a string literal.
// - A reference that does not resolve, or a cycle, is a problem on the holding parm.
//
// One evaluator per cook: it remembers every parm it evaluated, so a parm many
// expressions read is evaluated once.
import {
  isExpression,
  referenceTargetPath,
  resolveReferencePath,
  substituteReferences,
  type Graph,
  type Path,
} from "@lovely-nodes/core";
import { findParm, type ParmDeclaration, type PlainParmValue } from "../operations/index.js";
import { evaluateExpression, type ExpressionValue } from "../snippet/index.js";
import type { OperationLookup } from "./operationLookup.js";

export type ParmValueResult =
  | { readonly type: "value"; readonly value: PlainParmValue }
  | { readonly type: "problem"; readonly message: string };

export type ParmEvaluator = {
  /** The value of parm `parm` of the node at `path`, expressions evaluated. */
  readonly valueOf: (path: Path, parm: string) => ParmValueResult;
};

export function createParmEvaluator(graph: Graph, operationOf: OperationLookup): ParmEvaluator {
  const done = new Map<string, ParmValueResult>();
  const visiting = new Set<string>();

  function valueOf(path: Path, parm: string): ParmValueResult {
    const key = referenceTargetPath({ node: path, parm });
    const known = done.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) return problem(`${key} refers back to itself (a reference cycle)`);
    visiting.add(key);
    const result = evaluateParm(path, parm);
    visiting.delete(key);
    done.set(key, result);
    return result;
  }

  function evaluateParm(path: Path, parm: string): ParmValueResult {
    const node = graph.nodes[path];
    if (node === undefined) return problem(`there is no node ${path}`);
    const owner = operationOf(node.type)?.declaration;
    const declaration = owner === undefined ? undefined : findParm(owner, parm);
    const stored = Object.hasOwn(node.parms, parm) ? node.parms[parm] : declaration?.default;
    if (stored === undefined) return problem(`${path} has no parm '${parm}'`);
    if (!isExpression(stored)) return { type: "value", value: stored };
    return evaluateText(path, stored.expr, declaration);
  }

  function evaluateText(holder: Path, text: string, declaration: ParmDeclaration | undefined): ParmValueResult {
    let failure: string | undefined;
    const substituted = substituteReferences(text, (reference) => {
      const target = resolveReferencePath(holder, reference.path);
      const read: ParmValueResult =
        target === null ? problem("the path climbs above the root") : valueOf(target.node, target.parm);
      if (read.type === "problem") {
        failure ??= `(ch ${reference.path}): ${read.message}`;
        return "0";
      }
      const literal = literalOf(read.value);
      if (literal === undefined) failure ??= `(ch ${reference.path}): ${String(read.value)} is not a finite number`;
      return literal ?? "0";
    });
    if (failure !== undefined) return problem(failure);
    const result = evaluateExpression(substituted);
    if (!result.ok) {
      const first = result.problems.find((p) => p.severity === "error") ?? result.problems[0];
      return problem(`expression ${JSON.stringify(text)}: ${first?.message ?? "does not evaluate"}`);
    }
    return declaration === undefined ? { type: "value", value: result.value.value } : coerce(result.value, declaration);
  }

  return { valueOf };
}

function problem(message: string): ParmValueResult {
  return { type: "problem", message };
}

/** A plain value as text the snippet language reads back as the same value; undefined for a non-finite number. */
export function literalOf(value: PlainParmValue): string | undefined {
  if (typeof value === "boolean") return value ? "1.0" : "0.0";
  if (typeof value === "string") return stringLiteral(value);
  if (!Number.isFinite(value)) return undefined;
  const digits = String(Math.abs(value));
  const float = /[.e]/.test(digits) ? digits : `${digits}.0`;
  return value < 0 ? `(-${float})` : float;
}

const ESCAPES: Readonly<Record<string, string>> = { "\\": "\\\\", '"': '\\"', "\n": "\\n", "\r": "\\r", "\t": "\\t" };

function stringLiteral(text: string): string {
  return `"${text.replace(/[\\"\n\r\t]/g, (char) => ESCAPES[char] ?? char)}"`;
}

/**
 * An expression's value as a value of the parm's kind: numbers for int, float and
 * toggle (an int parm truncates a float, `// houdini-check`), text for string (a
 * number becomes its digits), a token for menu (a string that is a token, or an
 * int as the item's index).
 */
export function coerce(value: ExpressionValue, declaration: ParmDeclaration): ParmValueResult {
  const wants = `the parm '${declaration.name}' is ${declaration.kind === "int" ? "an" : "a"} ${declaration.kind}`;
  switch (declaration.kind) {
    case "float":
      return value.type === "string" ? problem(`the expression gives a string; ${wants}`) : { type: "value", value: value.value };
    case "int":
      return value.type === "string" ? problem(`the expression gives a string; ${wants}`) : { type: "value", value: Math.trunc(value.value) };
    case "toggle":
      return value.type === "string" ? problem(`the expression gives a string; ${wants}`) : { type: "value", value: value.value !== 0 };
    case "string":
      return { type: "value", value: String(value.value) };
    case "menu":
      return menuValue(value, declaration);
  }
}

function menuValue(value: ExpressionValue, declaration: ParmDeclaration): ParmValueResult {
  const tokens = (declaration.menu ?? []).map((item) => item.token);
  if (value.type === "string") {
    if (tokens.includes(value.value)) return { type: "value", value: value.value };
    return problem(`'${value.value}' is not an item of the menu '${declaration.name}' (${tokens.join(", ")})`);
  }
  const token = Number.isInteger(value.value) ? tokens[value.value] : undefined;
  if (token !== undefined) return { type: "value", value: token };
  return problem(`${value.value} is not an item index of the menu '${declaration.name}' (0 to ${tokens.length - 1})`);
}
