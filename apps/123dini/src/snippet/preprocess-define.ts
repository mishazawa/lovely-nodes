// Parsing the part of a `#define` after the word `define`.
import type { Macro } from "./preprocess-macros.js";
import {
  isBlank,
  isPunct,
  nextSignificant,
  trimBlanks,
  type PpToken,
} from "./preprocess-tokens.js";

export type DefineResult =
  | { type: "macro"; macro: Macro }
  | { type: "error"; message: string; column: number };

function error(message: string, column: number): DefineResult {
  return { type: "error", message, column };
}

/**
 * `NAME body` or `NAME(a, b) body`. The macro is function-like only when `(`
 * follows the name with no space. `tokens` hold no comments (replaced by spaces).
 */
export function parseDefine(tokens: readonly PpToken[], directiveColumn: number): DefineResult {
  const nameIndex = nextSignificant(tokens, 0);
  const nameToken = tokens[nameIndex];
  if (nameToken === undefined) return error("#define needs a macro name", directiveColumn);
  if (nameToken.type !== "ident") {
    return error(`macro name must be an identifier, not '${nameToken.text}'`, nameToken.column);
  }
  const name = nameToken.text;
  if (name === "defined") return error("'defined' cannot be a macro name", nameToken.column);

  if (!isPunct(tokens[nameIndex + 1], "(")) {
    const afterName = tokens[nameIndex + 1];
    if (afterName !== undefined && !isBlank(afterName)) {
      return error(`expected a space after the macro name '${name}'`, afterName.column);
    }
    const body = trimBlanks(tokens.slice(nameIndex + 1));
    const pasteError = checkPasteEnds(body);
    if (pasteError !== undefined) return pasteError;
    return { type: "macro", macro: { type: "object", name, body } };
  }

  const params: string[] = [];
  let k = nameIndex + 2;
  let expectName = true;
  for (;;) {
    k = nextSignificant(tokens, k);
    const token = tokens[k];
    if (token === undefined) return error(`missing ')' in the parameters of '${name}'`, nameToken.column);
    if (isPunct(token, ")") && (params.length === 0 || !expectName)) {
      k += 1;
      break;
    }
    if (expectName) {
      if (isPunct(token, ".")) return error("variadic macros are not supported", token.column);
      if (token.type !== "ident") return error(`expected a parameter name, not '${token.text}'`, token.column);
      if (params.includes(token.text)) return error(`duplicate macro parameter '${token.text}'`, token.column);
      params.push(token.text);
      expectName = false;
    } else if (isPunct(token, ",")) {
      expectName = true;
    } else {
      return error(`expected ',' or ')', not '${token.text}'`, token.column);
    }
    k += 1;
  }

  const body = trimBlanks(tokens.slice(k));
  const pasteError = checkPasteEnds(body);
  if (pasteError !== undefined) return pasteError;
  for (let b = 0; b < body.length; b++) {
    const token = body[b]!;
    if (!isPunct(token, "#")) continue;
    const operand = body[nextSignificant(body, b + 1)];
    if (operand === undefined || operand.type !== "ident" || !params.includes(operand.text)) {
      return error("'#' must be followed by a macro parameter", token.column);
    }
  }
  return { type: "macro", macro: { type: "function", name, params, body } };
}

function checkPasteEnds(body: readonly PpToken[]): DefineResult | undefined {
  const first = body[0];
  const last = body[body.length - 1];
  if (isPunct(first, "##") && first !== undefined) {
    return error("'##' cannot be at the start of a macro body", first.column);
  }
  if (isPunct(last, "##") && last !== undefined) {
    return error("'##' cannot be at the end of a macro body", last.column);
  }
  return undefined;
}
