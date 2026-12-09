// Evaluating the integer expression of `#if` / `#elif`, after `defined` and macros
// have been replaced. Identifiers left over are 0, as in C.
//
// Precedence: the vcc docs say the preprocessor evaluates expressions "left to
// right, unlike ANSI C". We use normal C precedence instead: it is what any C or
// VEX programmer expects, `#if A + B * C` written for one reading gives the same
// answer under the other in most real snippets, and a left-to-right reading is
// easy to switch to here if a Houdini run proves it matters (see the
// `houdini-check` test in preprocess-expr.test.ts).
//
// Values are 64-bit signed integers (BigInt wrapped with asIntN). Beyond the
// operators the docs list we also accept `<<`, `>>` and `?:`, as C does.
import { isBlank, type PpToken } from "./preprocess-tokens.js";

export type ConditionResult =
  | { type: "value"; value: bigint }
  | { type: "error"; message: string; column: number };

type Item =
  | { type: "number"; value: bigint; column: number }
  | { type: "op"; text: string; column: number };

const TWO_CHAR_OPS: ReadonlySet<string> = new Set(["&&", "||", "==", "!=", "<=", ">=", "<<", ">>"]);
const ONE_CHAR_OPS: ReadonlySet<string> = new Set([
  "(", ")", "!", "~", "*", "/", "%", "+", "-", "<", ">", "&", "^", "|", "?", ":",
]);

/** Binary operators by C precedence, higher binds tighter. */
const BINARY_PRECEDENCE: ReadonlyMap<string, number> = new Map([
  ["||", 1],
  ["&&", 2],
  ["|", 3],
  ["^", 4],
  ["&", 5],
  ["==", 6],
  ["!=", 6],
  ["<", 7],
  [">", 7],
  ["<=", 7],
  [">=", 7],
  ["<<", 8],
  [">>", 8],
  ["+", 9],
  ["-", 9],
  ["*", 10],
  ["/", 10],
  ["%", 10],
]);

const wrap = (value: bigint): bigint => BigInt.asIntN(64, value);
const truth = (value: boolean): bigint => (value ? 1n : 0n);

/** An integer constant: decimal, 0x hex, 0b binary, leading-0 octal, `_` separators, u/l suffixes. */
export function parseIntegerConstant(text: string): bigint | undefined {
  const plain = text.replace(/_/g, "").replace(/[uUlL]+$/, "");
  if (/^0[xX][0-9a-fA-F]+$/.test(plain) || /^0[bB][01]+$/.test(plain)) return wrap(BigInt(plain));
  if (/^0[0-7]*$/.test(plain)) return wrap(BigInt(`0o${plain.slice(1) || "0"}`));
  if (/^[1-9][0-9]*$/.test(plain)) return wrap(BigInt(plain));
  return undefined;
}

function toItems(tokens: readonly PpToken[]): Item[] | ConditionResult {
  const items: Item[] = [];
  for (let k = 0; k < tokens.length; k++) {
    const token = tokens[k]!;
    if (isBlank(token)) continue;
    if (token.type === "number") {
      const value = parseIntegerConstant(token.text);
      if (value === undefined) {
        const message = /[.eEpP]/.test(token.text) && !/^0[xX]/.test(token.text)
          ? `floating-point value '${token.text}' in #if: only integers are allowed`
          : `invalid integer constant '${token.text}' in #if`;
        return { type: "error", message, column: token.column };
      }
      items.push({ type: "number", value, column: token.column });
    } else if (token.type === "ident") {
      items.push({ type: "number", value: 0n, column: token.column });
    } else if (token.type === "punct") {
      const next = tokens[k + 1];
      const pair = next !== undefined && next.type === "punct" ? token.text + next.text : "";
      if (TWO_CHAR_OPS.has(pair)) {
        items.push({ type: "op", text: pair, column: token.column });
        k += 1;
      } else if (ONE_CHAR_OPS.has(token.text)) {
        items.push({ type: "op", text: token.text, column: token.column });
      } else {
        return { type: "error", message: `unexpected '${token.text}' in #if`, column: token.column };
      }
    } else {
      return { type: "error", message: `unexpected '${token.text}' in #if`, column: token.column };
    }
  }
  return items;
}

/** Evaluates a `#if` expression; `fallbackColumn` locates errors at the end of the line. */
export function evaluateCondition(tokens: readonly PpToken[], fallbackColumn: number): ConditionResult {
  const items = toItems(tokens);
  if (!Array.isArray(items)) return items;
  if (items.length === 0) return { type: "error", message: "#if with no expression", column: fallbackColumn };

  let position = 0;
  let failure: { message: string; column: number } | undefined;
  const fail = (message: string, column: number): bigint => {
    if (failure === undefined) failure = { message, column };
    return 0n;
  };
  const peekOp = (): string | undefined => {
    const item = items[position];
    return item !== undefined && item.type === "op" ? item.text : undefined;
  };
  const columnHere = (): number => items[position]?.column ?? fallbackColumn;

  // `live` is false on the side of && || ?: that is not evaluated: no division errors there.
  const parsePrimary = (live: boolean): bigint => {
    const item = items[position];
    if (item === undefined) return fail("unexpected end of #if expression", fallbackColumn);
    position += 1;
    if (item.type === "number") return item.value;
    if (item.text === "(") {
      const value = parseConditional(live);
      if (peekOp() !== ")") return fail("missing ')' in #if expression", columnHere());
      position += 1;
      return value;
    }
    if (item.text === "!") return truth(parsePrimary(live) === 0n);
    if (item.text === "~") return wrap(~parsePrimary(live));
    if (item.text === "-") return wrap(-parsePrimary(live));
    if (item.text === "+") return parsePrimary(live);
    return fail(`unexpected '${item.text}' in #if expression`, item.column);
  };

  const parseBinary = (minPrecedence: number, live: boolean): bigint => {
    let left = parsePrimary(live);
    for (;;) {
      const op = peekOp();
      const precedence = op === undefined ? undefined : BINARY_PRECEDENCE.get(op);
      if (op === undefined || precedence === undefined || precedence < minPrecedence) return left;
      const column = columnHere();
      position += 1;
      if (op === "&&") {
        const right = parseBinary(precedence + 1, live && left !== 0n);
        left = truth(left !== 0n && right !== 0n);
      } else if (op === "||") {
        const right = parseBinary(precedence + 1, live && left === 0n);
        left = truth(left !== 0n || right !== 0n);
      } else {
        left = applyBinary(op, left, parseBinary(precedence + 1, live), live, column, fail);
      }
    }
  };

  const parseConditional = (live: boolean): bigint => {
    const condition = parseBinary(1, live);
    if (peekOp() !== "?") return condition;
    position += 1;
    const whenTrue = parseConditional(live && condition !== 0n);
    if (peekOp() !== ":") return fail("expected ':' in #if expression", columnHere());
    position += 1;
    const whenFalse = parseConditional(live && condition === 0n);
    return condition !== 0n ? whenTrue : whenFalse;
  };

  const value = parseConditional(true);
  if (failure === undefined && position < items.length) {
    const item = items[position]!;
    fail(`unexpected '${item.type === "op" ? item.text : String(item.value)}' in #if expression`, item.column);
  }
  if (failure !== undefined) return { type: "error", ...failure };
  return { type: "value", value };
}

function applyBinary(
  op: string,
  a: bigint,
  b: bigint,
  live: boolean,
  column: number,
  fail: (message: string, column: number) => bigint,
): bigint {
  switch (op) {
    case "*":
      return wrap(a * b);
    case "/":
    case "%":
      if (b === 0n) return live ? fail("division by zero in #if", column) : 0n;
      return wrap(op === "/" ? a / b : a % b); // BigInt truncates toward zero, as C
    case "+":
      return wrap(a + b);
    case "-":
      return wrap(a - b);
    case "<<":
      return wrap(a << (b & 63n));
    case ">>":
      return wrap(a >> (b & 63n));
    case "<":
      return truth(a < b);
    case ">":
      return truth(a > b);
    case "<=":
      return truth(a <= b);
    case ">=":
      return truth(a >= b);
    case "==":
      return truth(a === b);
    case "!=":
      return truth(a !== b);
    case "&":
      return wrap(a & b);
    case "^":
      return wrap(a ^ b);
    default:
      return wrap(a | b);
  }
}
