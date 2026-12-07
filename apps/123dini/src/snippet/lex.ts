// The lexer: snippet text (after the preprocessor) → tokens with source ranges.
// Problems are collected, never thrown; the token stream always ends with an `eof` token.
import { snippetError, type SnippetProblem, type SourcePosition, type SourceRange } from "./problems.js";
import {
  PUNCTUATORS,
  isBindingPrefix,
  isKeyword,
  type BindingPrefix,
  type Punctuator,
  type Token,
} from "./tokens.js";

export type LexOptions = {
  /** C++ raw strings `R"delim(…)delim"`; on by default (vcc's `#pragma c++rawstrings`). */
  cppRawStrings?: boolean;
};

export type LexResult = { tokens: Token[]; problems: SnippetProblem[] };

type Scanner = {
  source: string;
  pos: number;
  lineStarts: number[];
  problems: SnippetProblem[];
  tokens: Token[];
  cppRawStrings: boolean;
};

const MAX_RAW_DELIMITER = 16;

export function lex(source: string, options: LexOptions = {}): LexResult {
  const s: Scanner = {
    source,
    pos: 0,
    lineStarts: lineStartsOf(source),
    problems: [],
    tokens: [],
    cppRawStrings: options.cppRawStrings ?? true,
  };
  while (s.pos < source.length) lexNext(s);
  s.tokens.push({ type: "eof", text: "", range: rangeOf(s, source.length, source.length) });
  return { tokens: mergeAdjacentStrings(s.tokens, source), problems: s.problems };
}

function lexNext(s: Scanner): void {
  const ch = s.source[s.pos] ?? "";
  const next = s.source[s.pos + 1] ?? "";
  if (isWhitespace(ch)) {
    s.pos++;
  } else if (ch === "/" && next === "/") {
    skipLineComment(s);
  } else if (ch === "/" && next === "*") {
    skipBlockComment(s);
  } else if (ch === "@") {
    lexBinding(s, s.pos, null, false);
  } else if (isBindingPrefix(ch) && bindingFollows(s.source, s.pos + 1)) {
    lexPrefixedBinding(s, ch);
  } else if (ch === "r" && (next === '"' || next === "'")) {
    lexRawString(s);
  } else if (ch === "R" && next === '"' && s.cppRawStrings && lexCppRawString(s)) {
    // lexed
  } else if (isIdentifierStart(ch)) {
    lexWord(s);
  } else if (isDigit(ch) || (ch === "." && isDigit(next))) {
    lexNumber(s);
  } else if (ch === '"' || ch === "'") {
    lexQuotedString(s, ch);
  } else {
    lexPunctuator(s);
  }
}

// ── Comments ────────────────────────────────────────────────────────────────

function skipLineComment(s: Scanner): void {
  const end = s.source.indexOf("\n", s.pos);
  s.pos = end === -1 ? s.source.length : end;
}

function skipBlockComment(s: Scanner): void {
  const end = s.source.indexOf("*/", s.pos + 2);
  if (end === -1) {
    s.problems.push(snippetError("unterminated comment", rangeOf(s, s.pos, s.pos + 2)));
    s.pos = s.source.length;
  } else {
    s.pos = end + 2;
  }
}

// ── Words and bindings ──────────────────────────────────────────────────────

function lexWord(s: Scanner): void {
  const start = s.pos;
  while (isIdentifierPart(s.source[s.pos] ?? "")) s.pos++;
  const text = s.source.slice(start, s.pos);
  const range = rangeOf(s, start, s.pos);
  if (isKeyword(text)) s.tokens.push({ type: "keyword", value: text, text, range });
  else s.tokens.push({ type: "identifier", value: text, text, range });
}

/** True when `@` or `[]@` starts at `pos`. */
function bindingFollows(source: string, pos: number): boolean {
  return source[pos] === "@" || source.startsWith("[]@", pos);
}

function lexPrefixedBinding(s: Scanner, prefix: BindingPrefix): void {
  const start = s.pos;
  s.pos++;
  const isArray = s.source[s.pos] === "[";
  if (isArray) s.pos += 2;
  lexBinding(s, start, prefix, isArray);
}

/** Lexes `@name` at `s.pos`; the token starts at `start` (before any prefix). */
function lexBinding(s: Scanner, start: number, prefix: BindingPrefix | null, isArray: boolean): void {
  s.pos++; // @
  const nameStart = s.pos;
  if (!isIdentifierStart(s.source[s.pos] ?? "")) {
    s.problems.push(snippetError("expected an attribute name after '@'", rangeOf(s, start, s.pos)));
    return;
  }
  while (isIdentifierPart(s.source[s.pos] ?? "")) s.pos++;
  s.tokens.push({
    type: "binding",
    prefix,
    isArray,
    name: s.source.slice(nameStart, s.pos),
    text: s.source.slice(start, s.pos),
    range: rangeOf(s, start, s.pos),
  });
}

// ── Numbers ─────────────────────────────────────────────────────────────────

function lexNumber(s: Scanner): void {
  const start = s.pos;
  const ch = s.source[s.pos];
  const radixMark = (s.source[s.pos + 1] ?? "").toLowerCase();
  if (ch === "0" && (radixMark === "x" || radixMark === "b")) {
    lexRadixInteger(s, radixMark === "x" ? 16 : 2);
    return;
  }
  const integerPart = readDigits(s, isDigit);
  let fractionPart: string | null = null;
  let exponentPart: string | null = null;
  if (s.source[s.pos] === ".") {
    s.pos++;
    fractionPart = readDigits(s, isDigit);
  }
  if (exponentFollows(s.source, s.pos)) {
    s.pos++;
    let sign = "";
    if (s.source[s.pos] === "+" || s.source[s.pos] === "-") sign = s.source[s.pos++] ?? "";
    exponentPart = sign + readDigits(s, isDigit);
  }
  const groups = [integerPart, fractionPart ?? "", exponentPart?.replace(/^[+-]/, "") ?? ""];
  const misplaced = groups.some((group) => !separatorsValid(group));
  checkSuffix(s, start);
  const text = s.source.slice(start, s.pos);
  const range = rangeOf(s, start, s.pos);
  if (misplaced) s.problems.push(snippetError("misplaced digit separator '_'", range));

  if (fractionPart !== null || exponentPart !== null) {
    const digits = `${integerPart || "0"}.${fractionPart ?? ""}e${exponentPart ?? "0"}`.replaceAll("_", "");
    s.tokens.push({ type: "float", value: Number(digits), text, range });
    return;
  }
  const digits = integerPart.replaceAll("_", "");
  if (digits.length > 1 && digits.startsWith("0")) {
    if (/[89]/.test(digits)) s.problems.push(snippetError("invalid digit in octal literal", range));
    s.tokens.push({ type: "int", value: parseInt(digits.replace(/[89]/g, "0"), 8), text, range });
    return;
  }
  s.tokens.push({ type: "int", value: Number(digits), text, range });
}

function lexRadixInteger(s: Scanner, radix: 16 | 2): void {
  const start = s.pos;
  s.pos += 2;
  const digits = readDigits(s, radix === 16 ? isHexDigit : isDigit);
  checkSuffix(s, start);
  const text = s.source.slice(start, s.pos);
  const range = rangeOf(s, start, s.pos);
  const clean = digits.replaceAll("_", "");
  if (clean === "") {
    s.problems.push(snippetError(`expected digits after '${text.slice(0, 2)}'`, range));
  } else if (radix === 2 && /[^01]/.test(clean)) {
    s.problems.push(snippetError("invalid digit in binary literal", range));
  } else if (!separatorsValid(digits)) {
    s.problems.push(snippetError("misplaced digit separator '_'", range));
  }
  const valid = clean !== "" && (radix === 16 || /^[01]+$/.test(clean));
  const value = valid ? parseInt(clean, radix) : 0;
  s.tokens.push({ type: "int", value, text, range });
}

function readDigits(s: Scanner, isDigitOf: (ch: string) => boolean): string {
  const start = s.pos;
  for (;;) {
    const ch = s.source[s.pos] ?? "";
    if (!isDigitOf(ch) && ch !== "_") break;
    s.pos++;
  }
  return s.source.slice(start, s.pos);
}

function exponentFollows(source: string, pos: number): boolean {
  const ch = source[pos];
  if (ch !== "e" && ch !== "E") return false;
  const next = source[pos + 1] ?? "";
  if (isDigit(next)) return true;
  return (next === "+" || next === "-") && isDigit(source[pos + 2] ?? "");
}

/** `_` only between two digits. */
function separatorsValid(digits: string): boolean {
  return !(digits.startsWith("_") || digits.endsWith("_") || digits.includes("__"));
}

/** Letters glued to a number (`1abc`, `2f`) are an error; they are consumed with it. */
function checkSuffix(s: Scanner, start: number): void {
  if (!isIdentifierPart(s.source[s.pos] ?? "")) return;
  const suffixStart = s.pos;
  while (isIdentifierPart(s.source[s.pos] ?? "")) s.pos++;
  s.problems.push(
    snippetError(`invalid suffix '${s.source.slice(suffixStart, s.pos)}' on number`, rangeOf(s, start, s.pos)),
  );
}

// ── Strings ─────────────────────────────────────────────────────────────────

const SIMPLE_ESCAPES: Readonly<Record<string, string>> = {
  n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "'": "'", "0": "\0",
  a: "\x07", b: "\b", f: "\f", v: "\v", "?": "?",
};

function lexQuotedString(s: Scanner, quote: string): void {
  const start = s.pos;
  s.pos++;
  let value = "";
  for (;;) {
    const ch = s.source[s.pos];
    if (ch === undefined || ch === "\n") {
      s.problems.push(snippetError("unterminated string", rangeOf(s, start, s.pos)));
      break;
    }
    if (ch === quote) {
      s.pos++;
      break;
    }
    if (ch === "\\") {
      value += readEscape(s);
    } else {
      value += ch;
      s.pos++;
    }
  }
  pushString(s, start, value);
}

/** Reads one escape at `s.pos` (the backslash). Unknown escapes are kept as written. */
function readEscape(s: Scanner): string {
  const letter = s.source[s.pos + 1];
  if (letter === undefined || letter === "\n") {
    s.pos++;
    return "\\";
  }
  const simple = SIMPLE_ESCAPES[letter];
  if (simple !== undefined) {
    s.pos += 2;
    return simple;
  }
  if (letter === "x") {
    const hex = /^[0-9a-fA-F]{1,2}/.exec(s.source.slice(s.pos + 2, s.pos + 4))?.[0];
    if (hex !== undefined) {
      s.pos += 2 + hex.length;
      return String.fromCharCode(parseInt(hex, 16));
    }
  }
  s.pos += 2;
  return "\\" + letter;
}

/** `r"…"` and `r'…'`: no escapes, on one line. */
function lexRawString(s: Scanner): void {
  const start = s.pos;
  const quote = s.source[s.pos + 1] ?? '"';
  s.pos += 2;
  const contentStart = s.pos;
  while (s.pos < s.source.length && s.source[s.pos] !== quote && s.source[s.pos] !== "\n") s.pos++;
  const value = s.source.slice(contentStart, s.pos);
  if (s.source[s.pos] === quote) s.pos++;
  else s.problems.push(snippetError("unterminated string", rangeOf(s, start, s.pos)));
  pushString(s, start, value);
}

/**
 * `R"delim(…)delim"`, may span lines. Returns false (consuming nothing) when the
 * delimiter is malformed, so `R` lexes as an identifier.
 */
function lexCppRawString(s: Scanner): boolean {
  const start = s.pos;
  const delimiterStart = start + 2;
  let open = delimiterStart;
  while (open < s.source.length && open - delimiterStart < MAX_RAW_DELIMITER) {
    const ch = s.source[open] ?? "";
    if (ch === "(") break;
    if (/[\s)\\"]/.test(ch)) return reportBadDelimiter(s, start, open);
    open++;
  }
  if (s.source[open] !== "(") return reportBadDelimiter(s, start, open);
  const closing = `)${s.source.slice(delimiterStart, open)}"`;
  const end = s.source.indexOf(closing, open + 1);
  if (end === -1) {
    s.problems.push(snippetError("unterminated raw string", rangeOf(s, start, open + 1)));
    s.pos = s.source.length;
    pushString(s, start, s.source.slice(open + 1));
    return true;
  }
  s.pos = end + closing.length;
  pushString(s, start, s.source.slice(open + 1, end));
  return true;
}

function reportBadDelimiter(s: Scanner, start: number, at: number): false {
  s.problems.push(
    snippetError(
      `invalid raw string delimiter (at most ${MAX_RAW_DELIMITER} characters, then '(')`,
      rangeOf(s, start, Math.min(at + 1, s.source.length)),
    ),
  );
  return false;
}

function pushString(s: Scanner, start: number, value: string): void {
  s.tokens.push({ type: "string", value, text: s.source.slice(start, s.pos), range: rangeOf(s, start, s.pos) });
}

/** `"a" "b"` → one string token `"ab"` spanning both, as in C. */
function mergeAdjacentStrings(tokens: Token[], source: string): Token[] {
  const merged: Token[] = [];
  for (const token of tokens) {
    const last = merged[merged.length - 1];
    if (token.type === "string" && last?.type === "string") {
      merged[merged.length - 1] = {
        type: "string",
        value: last.value + token.value,
        text: source.slice(last.range.start.offset, token.range.end.offset),
        range: { start: last.range.start, end: token.range.end },
      };
    } else {
      merged.push(token);
    }
  }
  return merged;
}

// ── Punctuators ─────────────────────────────────────────────────────────────

function lexPunctuator(s: Scanner): void {
  const start = s.pos;
  const two = s.source.slice(start, start + 2);
  const one = s.source[start] ?? "";
  const match = findPunctuator(two) ?? findPunctuator(one);
  if (match === undefined) {
    s.problems.push(snippetError(`unexpected character '${one}'`, rangeOf(s, start, start + 1)));
    s.pos++;
    return;
  }
  s.pos += match.length;
  s.tokens.push({ type: "punct", value: match, text: match, range: rangeOf(s, start, s.pos) });
}

function findPunctuator(text: string): Punctuator | undefined {
  return PUNCTUATORS.find((p) => p === text);
}

// ── Characters and positions ────────────────────────────────────────────────

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f" || ch === "\v";
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isHexDigit(ch: string): boolean {
  return isDigit(ch) || (ch >= "a" && ch <= "f") || (ch >= "A" && ch <= "F");
}

function isIdentifierStart(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}

function isIdentifierPart(ch: string): boolean {
  return isIdentifierStart(ch) || isDigit(ch);
}

function lineStartsOf(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "\n") starts.push(i + 1);
  }
  return starts;
}

function positionAt(s: Scanner, offset: number): SourcePosition {
  let low = 0;
  let high = s.lineStarts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((s.lineStarts[mid] ?? 0) <= offset) low = mid;
    else high = mid - 1;
  }
  return { line: low + 1, column: offset - (s.lineStarts[low] ?? 0) + 1, offset };
}

function rangeOf(s: Scanner, start: number, end: number): SourceRange {
  return { start: positionAt(s, start), end: positionAt(s, end) };
}
