// The parser's position in the token stream, its problems, and the helpers every
// parse function shares. A syntax error records a problem and unwinds with
// `PARSE_FAILURE` to the nearest statement, which resynchronizes; nothing escapes `parse`.
import { snippetError, spanRanges, type SnippetProblem, type SourceRange } from "./problems.js";
import { isTypeKeyword, type Keyword, type Punctuator, type Token } from "./tokens.js";
import type { TypeSpec } from "./ast.js";

export type Cursor = {
  tokens: Token[];
  index: number;
  problems: SnippetProblem[];
  /** Range of the last consumed token, for node ranges. */
  previous: SourceRange;
  /** Nesting of the tree built so far around the current position (see `nested`). */
  depth: number;
};

/**
 * How deeply expressions and statements may nest. The checker and the generator
 * recurse over the tree, so a deeper one would overflow the stack; real snippets
 * stay far below.
 */
export const MAX_NESTING = 256;

/** Thrown inside the parser only; caught by statement-level recovery. */
export const PARSE_FAILURE: unique symbol = Symbol("parse failure");

export function createCursor(tokens: Token[], problems: SnippetProblem[]): Cursor {
  const first = tokens[0];
  if (first === undefined) throw new Error("token stream must end with eof");
  return { tokens, index: 0, problems, previous: { start: first.range.start, end: first.range.start }, depth: 0 };
}

export function peek(c: Cursor, ahead = 0): Token {
  const last = c.tokens[c.tokens.length - 1] as Token;
  return c.tokens[c.index + ahead] ?? last;
}

export function advance(c: Cursor): Token {
  const token = peek(c);
  if (token.type !== "eof") c.index++;
  c.previous = token.range;
  return token;
}

export function isPunct(token: Token, value: Punctuator): boolean {
  return token.type === "punct" && token.value === value;
}

export function isKeywordToken(token: Token, value: Keyword): boolean {
  return token.type === "keyword" && token.value === value;
}

export function atPunct(c: Cursor, value: Punctuator, ahead = 0): boolean {
  return isPunct(peek(c, ahead), value);
}

export function atKeyword(c: Cursor, value: Keyword, ahead = 0): boolean {
  return isKeywordToken(peek(c, ahead), value);
}

export function atEnd(c: Cursor): boolean {
  return peek(c).type === "eof";
}

/** Consumes the punctuator if it is next. */
export function eatPunct(c: Cursor, value: Punctuator): boolean {
  if (!atPunct(c, value)) return false;
  advance(c);
  return true;
}

export function expectPunct(c: Cursor, value: Punctuator, context: string): Token {
  if (!atPunct(c, value)) fail(c, `expected '${value}' ${context}, found ${describe(peek(c))}`);
  return advance(c);
}

export function expectIdentifier(c: Cursor, what: string): Token & { type: "identifier" } {
  const token = peek(c);
  if (token.type !== "identifier") fail(c, `expected ${what}, found ${describe(token)}`);
  advance(c);
  return token;
}

/** Records an error at the next token (or `range`) and unwinds to statement recovery. */
export function fail(c: Cursor, message: string, range: SourceRange = peek(c).range): never {
  c.problems.push(snippetError(message, range));
  throw PARSE_FAILURE;
}

/** Records an error without unwinding. */
export function report(c: Cursor, message: string, range: SourceRange): void {
  c.problems.push(snippetError(message, range));
}

/** Parses one level deeper; past MAX_NESTING levels a problem. */
export function nested<T>(c: Cursor, parseInner: () => T): T {
  deepen(c, 1);
  c.depth++;
  try {
    return parseInner();
  } finally {
    c.depth--;
  }
}

/** Fails when `levels` more (a chain a loop builds: `a + b + c`, `a.b.c`) would nest too deeply. */
export function deepen(c: Cursor, levels: number): void {
  if (c.depth + levels > MAX_NESTING) fail(c, `nested too deeply (more than ${MAX_NESTING} levels)`);
}

export function isParseFailure(error: unknown): boolean {
  return error === PARSE_FAILURE;
}

export function rangeFrom(c: Cursor, start: SourceRange): SourceRange {
  return spanRanges(start, c.previous);
}

export function describe(token: Token): string {
  switch (token.type) {
    case "eof":
      return "end of snippet";
    case "string":
      return "a string";
    case "keyword":
      return `keyword '${token.text}'`;
    default:
      return `'${token.text}'`;
  }
}

// ── Types ───────────────────────────────────────────────────────────────────

/** True when a type starts here: a type keyword, or a struct name followed by a name (`foo bar`, `foo[] bar`). */
export function atTypeStart(c: Cursor, ahead = 0): boolean {
  const token = peek(c, ahead);
  if (token.type === "keyword") return isTypeKeyword(token.value);
  if (token.type !== "identifier") return false;
  const next = peek(c, ahead + 1);
  if (next.type === "identifier") return true;
  return isPunct(next, "[") && isPunct(peek(c, ahead + 2), "]") && peek(c, ahead + 3).type === "identifier";
}

/** Number of tokens a type takes at `ahead` (1, or 3 with `[]`); 0 when no type starts there. */
export function typeLengthAt(c: Cursor, ahead = 0): number {
  const token = peek(c, ahead);
  const named = (token.type === "keyword" && isTypeKeyword(token.value)) || token.type === "identifier";
  if (!named) return 0;
  return isPunct(peek(c, ahead + 1), "[") && isPunct(peek(c, ahead + 2), "]") ? 3 : 1;
}

/** A type keyword or struct name, optionally followed by `[]`. */
export function parseTypeSpec(c: Cursor): TypeSpec {
  const token = peek(c);
  const named = (token.type === "keyword" && isTypeKeyword(token.value)) || token.type === "identifier";
  if (!named) fail(c, `expected a type, found ${describe(token)}`);
  advance(c);
  let isArray = false;
  if (atPunct(c, "[") && atPunct(c, "]", 1)) {
    advance(c);
    advance(c);
    isArray = true;
  }
  return { type: "TypeSpec", name: token.text, isArray, range: rangeFrom(c, token.range) };
}
