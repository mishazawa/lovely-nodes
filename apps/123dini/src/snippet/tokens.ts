// Tokens of the snippet language and the fixed word and symbol lists of the lexer.
import type { SourceRange } from "./problems.js";

export const KEYWORDS = [
  "break", "bsdf", "char", "color", "const", "continue", "do", "dict", "else", "export",
  "false", "float", "for", "forpoints", "foreach", "function", "gather", "hpoint", "if",
  "illuminance", "import", "int", "integer", "matrix", "matrix2", "matrix3", "normal",
  "point", "return", "string", "struct", "true", "typedef", "union", "vector", "vector2",
  "vector4", "void", "while",
] as const;
export type Keyword = (typeof KEYWORDS)[number];

/** Keywords that name a type. Aliases (point, normal, color, hpoint, integer) are kept as written. */
export const TYPE_KEYWORDS = [
  "int", "integer", "float", "vector2", "vector", "vector4", "matrix2", "matrix3", "matrix",
  "string", "dict", "void", "bsdf", "point", "normal", "color", "hpoint",
] as const;
export type TypeKeyword = (typeof TYPE_KEYWORDS)[number];

/** Reserved words the language does not support (shading contexts, C leftovers). */
export const UNSUPPORTED_KEYWORDS = [
  "char", "forpoints", "gather", "illuminance", "import", "typedef", "union",
] as const;

/** Symbols, longest first within each length so a greedy match works. */
export const PUNCTUATORS = [
  "->", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "==", "!=", "~=", "<=", ">=",
  "&&", "||",
  "(", ")", "[", "]", "{", "}", ".", ",", ";", ":", "?", "+", "-", "*", "/", "%", "<", ">",
  "=", "!", "~", "&", "|", "^",
] as const;
export type Punctuator = (typeof PUNCTUATORS)[number];

/** Type prefixes of attribute bindings: `f@`, `u@`, `v@`, `p@`, `i@`, `2@`, `3@`, `4@`, `s@`, `d@`. */
export const BINDING_PREFIXES = ["f", "u", "v", "p", "i", "2", "3", "4", "s", "d"] as const;
export type BindingPrefix = (typeof BINDING_PREFIXES)[number];

type TokenBase = { text: string; range: SourceRange };

export type IntToken = TokenBase & { type: "int"; value: number };
export type FloatToken = TokenBase & { type: "float"; value: number };
/** Adjacent string literals are merged into one token, as in C. */
export type StringToken = TokenBase & { type: "string"; value: string };
export type IdentifierToken = TokenBase & { type: "identifier"; value: string };
export type KeywordToken = TokenBase & { type: "keyword"; value: Keyword };
export type PunctuatorToken = TokenBase & { type: "punct"; value: Punctuator };
/** `[prefix][[]]@name`, e.g. `@P`, `v@Cd`, `i[]@pts`. */
export type BindingToken = TokenBase & {
  type: "binding";
  prefix: BindingPrefix | null;
  isArray: boolean;
  name: string;
};
export type EndToken = TokenBase & { type: "eof" };

export type Token =
  | IntToken
  | FloatToken
  | StringToken
  | IdentifierToken
  | KeywordToken
  | PunctuatorToken
  | BindingToken
  | EndToken;

export function isKeyword(word: string): word is Keyword {
  return (KEYWORDS as readonly string[]).includes(word);
}

export function isTypeKeyword(word: string): word is TypeKeyword {
  return (TYPE_KEYWORDS as readonly string[]).includes(word);
}

export function isBindingPrefix(text: string): text is BindingPrefix {
  return (BINDING_PREFIXES as readonly string[]).includes(text);
}
