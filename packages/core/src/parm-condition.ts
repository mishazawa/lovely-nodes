import { isExpression, type ParmValue } from "./graph.js";

/**
 * Disable When and Hide When conditions (ADR 0041), Houdini's syntax at its
 * smallest: `{ mode != noise } { type == 0 }`. Braces are alternatives (or); the
 * `name op value` terms inside one are joined by and.
 */

export type ConditionOp = "==" | "!=" | "<" | "<=" | ">" | ">=";

/** A term's right side as written: its text (a quoted string without quotes or escapes) and whether it was quoted. */
export type ConditionValue = { readonly text: string; readonly quoted: boolean };

/** `parm op value`. `parm` is a stored parm name; in a multiparm's block it may hold `#`, the same instance. */
export type ConditionTerm = { readonly parm: string; readonly op: ConditionOp; readonly value: ConditionValue };

/** A group `{ … }`: true when every term is. */
export type ConditionGroup = readonly ConditionTerm[];

export type ParsedCondition =
  | { readonly ok: true; readonly groups: readonly ConditionGroup[] }
  | { readonly ok: false; readonly at: number; readonly message: string };

const OPS: readonly ConditionOp[] = ["==", "!=", "<=", ">=", "<", ">"];

/**
 * Parses a condition. Empty text (or only whitespace) is no groups, a condition
 * that never holds. A failure says at which character and why.
 */
export function parseParmCondition(text: string): ParsedCondition {
  const groups: ConditionGroup[] = [];
  let at = skipSpace(text, 0);
  while (at < text.length) {
    if (text[at] !== "{") return failure(at, "expected {");
    at = skipSpace(text, at + 1);
    const terms: ConditionTerm[] = [];
    while (text[at] !== "}") {
      if (at >= text.length) return failure(at, "expected }");
      const term = parseTerm(text, at);
      if (!term.ok) return term;
      terms.push(term.term);
      at = skipSpace(text, term.end);
    }
    groups.push(terms);
    at = skipSpace(text, at + 1);
  }
  return { ok: true, groups };
}

function parseTerm(
  text: string,
  start: number,
): { ok: true; term: ConditionTerm; end: number } | { ok: false; at: number; message: string } {
  let at = start;
  if (!isNameStart(text.charCodeAt(at))) return failure(at, "expected a parm name");
  while (at < text.length && isNamePart(text.charCodeAt(at))) at++;
  const parm = text.slice(start, at);
  at = skipSpace(text, at);
  const op = OPS.find((candidate) => text.startsWith(candidate, at));
  if (op === undefined) return failure(at, "expected one of == != < <= > >=");
  at = skipSpace(text, at + op.length);
  const value = parseValue(text, at);
  if (!value.ok) return value;
  return { ok: true, term: { parm, op, value: value.value }, end: value.end };
}

function parseValue(
  text: string,
  start: number,
): { ok: true; value: ConditionValue; end: number } | { ok: false; at: number; message: string } {
  const quote = text[start];
  if (quote === '"' || quote === "'") {
    let value = "";
    let at = start + 1;
    while (at < text.length && text[at] !== quote) {
      // A backslash takes the next character as it is.
      if (text[at] === "\\" && at + 1 < text.length) at++;
      value += text[at];
      at++;
    }
    if (at >= text.length) return failure(start, "unclosed quote");
    return { ok: true, value: { text: value, quoted: true }, end: at + 1 };
  }
  let at = start;
  while (at < text.length && !isSpace(text[at]) && !"{}\"'".includes(text[at] ?? "")) at++;
  if (at === start) return failure(start, "expected a value");
  return { ok: true, value: { text: text.slice(start, at), quoted: false }, end: at };
}

function failure(at: number, message: string): { ok: false; at: number; message: string } {
  return { ok: false, at, message };
}

function skipSpace(text: string, start: number): number {
  let at = start;
  while (at < text.length && isSpace(text[at])) at++;
  return at;
}

function isSpace(char: string | undefined): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\r";
}

function isNameStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isNamePart(code: number): boolean {
  return isNameStart(code) || (code >= 48 && code <= 57) || code === 35;
}

/**
 * Whether the condition holds for the parms `read` gives: some group has every
 * term true. A term is false when its parm is unknown (`read` gives undefined),
 * holds an expression, or the comparison does not fit: a number (a toggle reads
 * as 1 or 0) needs an unquoted literal that reads as a number and takes all six
 * operators; a string is compared with the literal's text by `==` and `!=` only.
 */
export function conditionHolds(groups: readonly ConditionGroup[], read: (parm: string) => ParmValue | undefined): boolean {
  return groups.some((group) => group.every((term) => termHolds(term, read(term.parm))));
}

function termHolds(term: ConditionTerm, value: ParmValue | undefined): boolean {
  if (value === undefined || isExpression(value)) return false;
  if (typeof value === "string") {
    if (term.op === "==") return value === term.value.text;
    if (term.op === "!=") return value !== term.value.text;
    return false;
  }
  const left = typeof value === "boolean" ? (value ? 1 : 0) : value;
  const right = numberOf(term.value);
  if (right === null) return false;
  switch (term.op) {
    case "==":
      return left === right;
    case "!=":
      return left !== right;
    case "<":
      return left < right;
    case "<=":
      return left <= right;
    case ">":
      return left > right;
    case ">=":
      return left >= right;
  }
}

function numberOf(value: ConditionValue): number | null {
  if (value.quoted || value.text.trim() === "") return null;
  const number = Number(value.text);
  return Number.isFinite(number) ? number : null;
}
