// Macro expansion over a token list, with C semantics: arguments are expanded
// before substitution (except next to `#` and `##`), the result is rescanned
// together with the text that follows, and hide sets stop a macro from expanding
// inside its own expansion.
import type { PreprocessProblem } from "./preprocess.js";
import { SNIPPET_FILE_NAME, type Macro } from "./preprocess-macros.js";
import {
  CODE,
  isBlank,
  isPunct,
  markAttributeNames,
  nextSignificant,
  tokenizeLine,
  trimBlanks,
  type PpToken,
} from "./preprocess-tokens.js";

type FunctionMacro = Extract<Macro, { type: "function" }>;
type ExpandingMacro = Extract<Macro, { type: "object" | "function" }>;

type CallResult =
  | { type: "notCall" }
  | { type: "error"; consumed: PpToken[]; message: string }
  | { type: "call"; args: PpToken[][]; newlines: PpToken[]; close: PpToken };

function pushReversed(stack: PpToken[], tokens: readonly PpToken[]): void {
  for (let k = tokens.length - 1; k >= 0; k--) stack.push(tokens[k]!);
}

function union(a: ReadonlySet<string> | undefined, b: ReadonlySet<string>): ReadonlySet<string> {
  if (a === undefined || a.size === 0) return b;
  const result = new Set(a);
  for (const name of b) result.add(name);
  return result;
}

function intersection(
  a: ReadonlySet<string> | undefined,
  b: ReadonlySet<string> | undefined,
): ReadonlySet<string> | undefined {
  if (a === undefined || b === undefined) return undefined;
  const result = new Set<string>();
  for (const name of a) if (b.has(name)) result.add(name);
  return result;
}

/**
 * Expands every macro in `tokens`. Problems (bad calls) are appended to
 * `problems`; the call's tokens are then left unexpanded in place.
 */
export function expandMacros(
  tokens: readonly PpToken[],
  macros: ReadonlyMap<string, Macro>,
  problems: PreprocessProblem[],
): PpToken[] {
  const stack: PpToken[] = [];
  pushReversed(stack, tokens);
  const out: PpToken[] = [];
  while (stack.length > 0) {
    const token = stack.pop()!;
    if (token.type !== "ident" || token.noExpand === true) {
      out.push(token);
      continue;
    }
    const macro = macros.get(token.text);
    if (macro === undefined) {
      out.push(token);
      continue;
    }
    if (token.hide !== undefined && token.hide.has(token.text)) {
      out.push({ ...token, noExpand: true }); // "painted blue": never expands again
      continue;
    }
    if (macro.type === "line") {
      out.push({ ...token, type: "number", text: String(token.line) });
    } else if (macro.type === "file") {
      out.push({ ...token, type: "string", text: `"${SNIPPET_FILE_NAME}"` });
    } else if (macro.type === "object") {
      const hide = union(token.hide, new Set([macro.name]));
      pushReversed(stack, substitute(macro, [], token, hide, macros, problems));
    } else {
      const call = collectCall(stack, macro);
      if (call.type === "notCall") {
        out.push(token);
      } else if (call.type === "error") {
        problems.push({ severity: "error", message: call.message, line: token.line, column: token.column });
        out.push({ ...token, noExpand: true });
        pushReversed(stack, call.consumed);
      } else {
        const hide = union(intersection(token.hide, call.close.hide), new Set([macro.name]));
        // Newlines inside the call move after the expansion, so later lines keep their numbers.
        pushReversed(stack, call.newlines);
        pushReversed(stack, substitute(macro, call.args, token, hide, macros, problems));
      }
    }
  }
  return out;
}

/**
 * If the next non-blank token on `stack` is `(`, pops the whole call and splits its
 * arguments at top-level commas (only parentheses nest, as in C). Newlines and
 * comments inside the call become single spaces in the arguments.
 */
function collectCall(stack: PpToken[], macro: FunctionMacro): CallResult {
  let k = stack.length - 1;
  while (k >= 0 && isBlank(stack[k]!)) k -= 1;
  if (k < 0 || !isPunct(stack[k], "(")) return { type: "notCall" };

  const consumed: PpToken[] = [];
  const newlines: PpToken[] = [];
  while (stack.length > k) {
    const token = stack.pop()!;
    consumed.push(token);
    if (token.type === "newline") newlines.push(token);
  }

  const args: PpToken[][] = [[]];
  let depth = 0;
  for (;;) {
    const token = stack.pop();
    if (token === undefined) {
      return { type: "error", consumed, message: `unterminated call to macro '${macro.name}'` };
    }
    consumed.push(token);
    if (token.type === "newline") newlines.push(token);
    if (isPunct(token, ")")) {
      if (depth === 0) {
        const trimmed = args.map(trimBlanks);
        const noArgs = macro.params.length === 0 && trimmed.length === 1 && trimmed[0]!.length === 0;
        const finalArgs = noArgs ? [] : trimmed;
        if (finalArgs.length !== macro.params.length) {
          const expected = macro.params.length;
          return {
            type: "error",
            consumed,
            message: `macro '${macro.name}' takes ${expected} argument${expected === 1 ? "" : "s"}, got ${finalArgs.length}`,
          };
        }
        return { type: "call", args: finalArgs, newlines, close: token };
      }
      depth -= 1;
    } else if (isPunct(token, "(")) {
      depth += 1;
    } else if (isPunct(token, ",") && depth === 0) {
      args.push([]);
      continue;
    }
    const current = args[args.length - 1]!;
    current.push(isBlank(token) ? { ...token, type: "space", text: " " } : token);
  }
}

/** C's `#`: the argument's spelling as a string literal, inner whitespace collapsed. */
function stringize(arg: readonly PpToken[], at: PpToken): PpToken {
  let text = "";
  let pendingSpace = false;
  for (let k = 0; k < arg.length; k++) {
    const token = arg[k]!;
    if (isBlank(token)) {
      pendingSpace = text.length > 0;
      continue;
    }
    if (pendingSpace) text += " ";
    pendingSpace = false;
    text += token.type === "string" ? token.text.replace(/[\\"]/g, (c) => `\\${c}`) : token.text;
  }
  return { type: "string", text: `"${text}"`, line: at.line, column: at.column };
}

/** C's `##`: the two spellings joined and tokenized again. */
function paste(left: PpToken, right: PpToken): PpToken[] {
  return tokenizeLine(left.text + right.text, left.line, CODE).tokens;
}

function trimEndBlanks(tokens: PpToken[]): void {
  while (tokens.length > 0 && isBlank(tokens[tokens.length - 1]!)) tokens.pop();
}

/**
 * The macro body with parameters replaced, `#` and `##` applied. Every token gets
 * the position of the macro name and the hide set `hide` added to its own.
 */
function substitute(
  macro: ExpandingMacro,
  args: readonly PpToken[][],
  at: PpToken,
  hide: ReadonlySet<string>,
  macros: ReadonlyMap<string, Macro>,
  problems: PreprocessProblem[],
): PpToken[] {
  const params = macro.type === "function" ? macro.params : [];
  const body = macro.body;
  const expandedArgs = new Map<number, PpToken[]>();
  const paramIndex = (token: PpToken | undefined): number =>
    token !== undefined && token.type === "ident" ? params.indexOf(token.text) : -1;
  const expandedArg = (index: number): PpToken[] => {
    let expanded = expandedArgs.get(index);
    if (expanded === undefined) {
      expanded = expandMacros(args[index]!, macros, problems);
      expandedArgs.set(index, expanded);
    }
    return expanded;
  };
  // A parameter's raw tokens; an empty argument is a placemarker so `##` has an operand.
  const rawArg = (index: number): PpToken[] => {
    const arg = args[index]!;
    return arg.length > 0 ? arg : [{ type: "placemarker", text: "", line: at.line, column: at.column }];
  };

  const result: PpToken[] = [];
  let k = 0;
  while (k < body.length) {
    const token = body[k]!;
    if (macro.type === "function" && isPunct(token, "#")) {
      const j = nextSignificant(body, k + 1);
      const p = paramIndex(body[j]);
      if (p >= 0) {
        result.push(stringize(args[p]!, at));
        k = j + 1;
        continue;
      }
    }
    if (isPunct(token, "##")) {
      const j = nextSignificant(body, k + 1);
      const operandToken = body[j];
      if (operandToken === undefined) {
        k += 1;
        continue;
      }
      const p = paramIndex(operandToken);
      const operand = p >= 0 ? rawArg(p) : [operandToken];
      trimEndBlanks(result);
      const left = result.pop();
      const right = operand[0]!;
      if (left === undefined || left.type === "placemarker") {
        result.push(...operand);
      } else if (right.type === "placemarker") {
        result.push(left);
      } else {
        result.push(...paste(left, right), ...operand.slice(1));
      }
      k = j + 1;
      continue;
    }
    const p = paramIndex(token);
    if (p >= 0) {
      const beforePaste = isPunct(body[nextSignificant(body, k + 1)], "##");
      const afterAt = isPunct(body[k - 1], "@"); // `@name`: an attribute name, kept as written
      result.push(...(beforePaste ? rawArg(p) : afterAt ? args[p]! : expandedArg(p)));
      k += 1;
      continue;
    }
    result.push(token);
    k += 1;
  }

  const placed: PpToken[] = [];
  for (let r = 0; r < result.length; r++) {
    const token = result[r]!;
    if (token.type === "placemarker") continue;
    placed.push({ ...token, line: at.line, column: at.column, hide: union(token.hide, hide) });
  }
  return markAttributeNames(placed);
}
