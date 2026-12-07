// Preprocessing tokens: the coarse tokens the preprocessor works with. Not the
// lexer's tokens: enough to find identifiers outside strings and comments, collect
// macro arguments and rebuild the text exactly (joining every token's `text` gives
// back the input line).

export type PpTokenType =
  | "ident"
  | "number" // a C "pp-number": 1, 0x1F, 1.5e-3, 2.0f; never split into identifiers
  | "string" // '…', "…", r"…", R"delim(…)delim" (or the part of a raw string on one line)
  | "punct" // one character, except "##"
  | "space"
  | "newline"
  | "comment" // a comment, or the part of a block comment on one line
  | "placemarker"; // an empty macro argument during token pasting; never in output

export type PpToken = {
  type: PpTokenType;
  text: string;
  /** 1-based source line; for tokens from a macro expansion, the line of the macro name. */
  line: number;
  /** 1-based column in the logical (continuation-joined) line. */
  column: number;
  /** Never expanded as a macro: attribute names after `@`, attribute prefixes, painted tokens. */
  noExpand?: boolean;
  /** Macros whose expansion produced this token (C's "hide set"): they do not expand it again. */
  hide?: ReadonlySet<string>;
};

/** Where a line starts: in code, inside a block comment, or inside a multi-line raw string. */
export type LexState =
  | { type: "code" }
  | { type: "blockComment" }
  | { type: "rawString"; close: string };

export const CODE: LexState = { type: "code" };

/** Attribute type prefixes that are identifiers: `v@P`, `f@mass`, `i[]@list`. */
const ATTRIBUTE_PREFIXES: ReadonlySet<string> = new Set(["f", "u", "v", "p", "i", "s", "d"]);

function isSpace(c: string): boolean {
  return c === " " || c === "\t" || c === "\f" || c === "\v" || c === "\r";
}

function isDigit(c: string): boolean {
  return c >= "0" && c <= "9";
}

function isIdentStart(c: string): boolean {
  return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
}

function isIdentPart(c: string): boolean {
  return isIdentStart(c) || isDigit(c);
}

/** End index (exclusive) of a quoted string starting at `start`, or the line end if unterminated. */
function quotedStringEnd(text: string, start: number): number {
  const quote = text.charAt(start);
  let j = start + 1;
  while (j < text.length) {
    const c = text.charAt(j);
    if (c === "\\") {
      j += 2;
    } else if (c === quote) {
      return j + 1;
    } else {
      j += 1;
    }
  }
  return text.length;
}

/**
 * A raw string whose prefix `r`/`R` ends just before `quoteIndex`. `R"delim(…)delim"`
 * (C++ form, may span lines) or `r"…"` (no escapes, ends at the next quote, one line).
 */
function rawString(
  text: string,
  quoteIndex: number,
): { end: number; state: LexState } {
  const cxx = /^"([^\s()\\"]{0,16})\(/.exec(text.slice(quoteIndex));
  if (cxx !== null) {
    const close = `)${cxx[1] ?? ""}"`;
    const found = text.indexOf(close, quoteIndex + cxx[0].length);
    if (found < 0) return { end: text.length, state: { type: "rawString", close } };
    return { end: found + close.length, state: CODE };
  }
  const found = text.indexOf('"', quoteIndex + 1);
  return { end: found < 0 ? text.length : found + 1, state: CODE };
}

function numberEnd(text: string, start: number): number {
  let j = start + 1;
  while (j < text.length) {
    const c = text.charAt(j);
    const previous = text.charAt(j - 1);
    if ((c === "+" || c === "-") && "eEpP".includes(previous)) {
      j += 1;
    } else if (isIdentPart(c) || c === ".") {
      j += 1;
    } else {
      break;
    }
  }
  return j;
}

/**
 * Tokenizes one logical line (no newline in `text`), starting in `start` state.
 * Returns the tokens and the state the next line starts in.
 */
export function tokenizeLine(
  text: string,
  line: number,
  start: LexState,
): { tokens: PpToken[]; state: LexState } {
  const tokens: PpToken[] = [];
  const push = (type: PpTokenType, from: number, to: number): void => {
    tokens.push({ type, text: text.slice(from, to), line, column: from + 1 });
  };
  let state = start;
  let i = 0;

  if (state.type === "blockComment") {
    const end = text.indexOf("*/");
    if (end < 0) {
      if (text.length > 0) push("comment", 0, text.length);
      return { tokens, state };
    }
    push("comment", 0, end + 2);
    i = end + 2;
    state = CODE;
  } else if (state.type === "rawString") {
    const end = text.indexOf(state.close);
    if (end < 0) {
      if (text.length > 0) push("string", 0, text.length);
      return { tokens, state };
    }
    push("string", 0, end + state.close.length);
    i = end + state.close.length;
    state = CODE;
  }

  while (i < text.length) {
    const c = text.charAt(i);
    const next = text.charAt(i + 1);
    if (isSpace(c)) {
      let j = i + 1;
      while (j < text.length && isSpace(text.charAt(j))) j += 1;
      push("space", i, j);
      i = j;
    } else if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) {
        push("comment", i, text.length);
        return { tokens: markAttributeNames(tokens), state: { type: "blockComment" } };
      }
      push("comment", i, end + 2);
      i = end + 2;
    } else if (c === "/" && next === "/") {
      push("comment", i, text.length);
      i = text.length;
    } else if (c === '"' || c === "'") {
      const end = quotedStringEnd(text, i);
      push("string", i, end);
      i = end;
    } else if (isIdentStart(c)) {
      let j = i + 1;
      while (j < text.length && isIdentPart(text.charAt(j))) j += 1;
      if (j === i + 1 && (c === "r" || c === "R") && text.charAt(j) === '"') {
        const raw = rawString(text, j);
        push("string", i, raw.end);
        if (raw.state.type !== "code") {
          return { tokens: markAttributeNames(tokens), state: raw.state };
        }
        i = raw.end;
      } else {
        push("ident", i, j);
        i = j;
      }
    } else if (isDigit(c) || (c === "." && isDigit(next))) {
      const end = numberEnd(text, i);
      push("number", i, end);
      i = end;
    } else if (c === "#" && next === "#") {
      push("punct", i, i + 2);
      i += 2;
    } else {
      push("punct", i, i + 1);
      i += 1;
    }
  }
  return { tokens: markAttributeNames(tokens), state };
}

function isPunctText(token: PpToken | undefined, text: string): boolean {
  return token !== undefined && token.type === "punct" && token.text === text;
}

/**
 * Marks identifiers that are part of an attribute binding as not expandable: the
 * name after `@` (`@P`, `v@P`, `@opinput1_P`) and a type prefix directly before
 * `@` or `[]@` (`v@P`, `i[]@list`). Tokens must be adjacent (no space between).
 */
export function markAttributeNames(tokens: readonly PpToken[]): PpToken[] {
  const result: PpToken[] = [];
  for (let k = 0; k < tokens.length; k++) {
    const token = tokens[k]!;
    let attribute = false;
    if (token.type === "ident") {
      if (isPunctText(tokens[k - 1], "@")) {
        attribute = true;
      } else if (ATTRIBUTE_PREFIXES.has(token.text)) {
        attribute =
          isPunctText(tokens[k + 1], "@") ||
          (isPunctText(tokens[k + 1], "[") &&
            isPunctText(tokens[k + 2], "]") &&
            isPunctText(tokens[k + 3], "@"));
      }
    }
    result.push(attribute && token.noExpand !== true ? { ...token, noExpand: true } : token);
  }
  return result;
}

/** Space, newline or comment: what C treats as whitespace between tokens. */
export function isBlank(token: PpToken): boolean {
  return token.type === "space" || token.type === "newline" || token.type === "comment";
}

export function isPunct(token: PpToken | undefined, text: string): boolean {
  return isPunctText(token, text);
}

/** The text of a token list, exactly. */
export function spell(tokens: readonly PpToken[]): string {
  let text = "";
  for (let k = 0; k < tokens.length; k++) text += tokens[k]!.text;
  return text;
}

/** Index of the first non-blank token at or after `from`, or `tokens.length`. */
export function nextSignificant(tokens: readonly PpToken[], from: number): number {
  let k = from;
  while (k < tokens.length && isBlank(tokens[k]!)) k += 1;
  return k;
}

/** The tokens without leading and trailing blanks. */
export function trimBlanks(tokens: readonly PpToken[]): PpToken[] {
  let start = 0;
  let end = tokens.length;
  while (start < end && isBlank(tokens[start]!)) start += 1;
  while (end > start && isBlank(tokens[end - 1]!)) end -= 1;
  return tokens.slice(start, end);
}
