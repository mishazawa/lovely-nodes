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
// - `detail("path", "name", index)` reads a detail attribute of another node's
//   geometry (Houdini's hscript `detail()`; ADR 0021, a For-Each's metadata): the
//   path is read from the holding node, its geometry cooked by the cook, and the
//   call replaced by the value's literal before evaluation. Its arguments are
//   literals. A value read this way is not remembered: in a loop it changes from
//   one iteration to the next.
//
// One evaluator per cook: it remembers every parm it evaluated, so a parm many
// expressions read is evaluated once.
import {
  isExpression,
  referenceTargetPath,
  resolveNodePath,
  resolveReferencePath,
  substituteReferences,
  type Graph,
  type Path,
} from "@lovely-nodes/core";
import { getAttribute, type Geometry } from "../geometry/index.js";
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

/** The cooked geometry of the node at a path, for `detail()`; undefined when it has none. */
export type GeometryOf = (path: Path) => Geometry | undefined;

export function createParmEvaluator(graph: Graph, operationOf: OperationLookup, geometryOf?: GeometryOf): ParmEvaluator {
  const done = new Map<string, ParmValueResult>();
  const visiting = new Set<string>();
  /** How many `detail()` calls were read so far: a value whose evaluation read one is not remembered. */
  let geometryReads = 0;

  function valueOf(path: Path, parm: string): ParmValueResult {
    const key = referenceTargetPath({ node: path, parm });
    const known = done.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) return problem(`${key} refers back to itself (a reference cycle)`);
    visiting.add(key);
    const readsBefore = geometryReads;
    const result = evaluateParm(path, parm);
    visiting.delete(key);
    if (geometryReads === readsBefore) done.set(key, result);
    return result;
  }

  /** The text with each `detail("path", "name", index)` replaced by the value's literal, or why one cannot be read. */
  function substituteDetails(holder: Path, text: string): { readonly text: string } | { readonly problem: string } {
    let failure: string | undefined;
    const replaced = text.replace(DETAIL_CALL, (call: string, rawPath: string, rawName: string, rawIndex: string | undefined) => {
      geometryReads++;
      const path = unescape(rawPath);
      const name = unescape(rawName);
      const target = resolveNodePath(holder, path);
      const geometry = target === null || graph.nodes[target] === undefined ? undefined : geometryOf?.(target);
      if (geometry === undefined) {
        failure ??= `${call}: '${path}' names no node with geometry`;
        return "0";
      }
      const value = detailValue(geometry, name, rawIndex === undefined ? 0 : Number(rawIndex));
      if (value === undefined) {
        failure ??= `${call}: ${target} has no detail attribute '${name}'`;
        return "0";
      }
      return literalOf(value) ?? "0";
    });
    return failure === undefined ? { text: replaced } : { problem: failure };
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

  function evaluateText(holder: Path, written: string, declaration: ParmDeclaration | undefined): ParmValueResult {
    const details = substituteDetails(holder, written);
    if ("problem" in details) return problem(details.problem);
    const text = details.text;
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
      return problem(`expression ${JSON.stringify(written)}: ${first?.message ?? "does not evaluate"}`);
    }
    return declaration === undefined ? { type: "value", value: result.value.value } : coerce(result.value, declaration);
  }

  return { valueOf };
}

/** `detail("path", "name")` or `detail("path", "name", index)`, every argument a literal. */
const DETAIL_CALL = /\bdetail\s*\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*(?:,\s*(\d+)\s*)?\)/g;

function unescape(text: string): string {
  return text.replace(/\\(.)/g, "$1");
}

/** Component `index` of a detail attribute (0 for a single number), or a string attribute's text. */
function detailValue(geometry: Geometry, name: string, index: number): PlainParmValue | undefined {
  const attribute = getAttribute(geometry, "detail", name);
  if (attribute === undefined) return undefined;
  if (attribute.type === "string") return attribute.strings[attribute.indices[0] as number] ?? "";
  if (index >= attribute.size) return undefined;
  return attribute.values[index];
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
    case "node":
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
