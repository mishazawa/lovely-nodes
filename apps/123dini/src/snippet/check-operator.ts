// The operator typing table (SideFX `vex/lang`, ADR 0002): for an operator and its
// operand types, the types the operands are converted to and the result type.
// Pure; the caller has already ruled out error types.
//
// Arithmetic `+ - * / %`:
// - int ⊕ int → int; int with float → float.
// - scalar ⊕ vector or matrix → the vector or matrix, component-wise (`%` not on matrices).
// - vector ⊕ vector → component-wise; different sizes give the larger, the shorter
//   padded with {0,0,0,1}.
// - matrix ± matrix component-wise, matrix * matrix the product (same sizes).
// - vector * matrix: row vector times matrix (same size), or vector * matrix (4×4)
//   as a point transform (w = 1). matrix * vector is an error (write `v * m`).
// - string + string concatenates; strings take no other arithmetic.
// Comparisons give int: `< > <= >=` on scalars and on strings; `== !=` also on two
// vectors or matrices of the same type; `~=` matches a string against a glob.
// Bitwise `& | ^` are int only.
import type { BinaryOperator } from "./ast.js";
import {
  FLOAT,
  INT,
  STRING,
  isScalar,
  matrixSize,
  typeEquals,
  typeName,
  vectorSize,
  vectorType,
  type Type,
} from "./types.js";

export type OperatorTyping =
  | { readonly type: "ok"; readonly left: Type; readonly right: Type; readonly result: Type }
  | { readonly type: "error"; readonly message: string };

const ok = (left: Type, right: Type, result: Type): OperatorTyping => ({ type: "ok", left, right, result });
const fail = (message: string): OperatorTyping => ({ type: "error", message });

function cannot(operator: string, left: Type, right: Type): OperatorTyping {
  return fail(`cannot apply '${operator}' to ${typeName(left)} and ${typeName(right)}`);
}

/** int ⊕ int stays int; any float makes both float. */
function scalarPair(left: Type, right: Type): Type {
  return left.type === "int" && right.type === "int" ? INT : FLOAT;
}

export function binaryTyping(operator: BinaryOperator, left: Type, right: Type): OperatorTyping {
  switch (operator) {
    case "+":
    case "-":
    case "*":
    case "/":
    case "%":
      return arithmeticTyping(operator, left, right);
    case "<":
    case ">":
    case "<=":
    case ">=":
      return orderingTyping(operator, left, right);
    case "==":
    case "!=":
      return equalityTyping(operator, left, right);
    case "~=":
      return left.type === "string" && right.type === "string" ? ok(STRING, STRING, INT) : cannot(operator, left, right);
    case "&":
    case "|":
    case "^":
      return left.type === "int" && right.type === "int" ? ok(INT, INT, INT) : cannot(operator, left, right);
  }
}

function arithmeticTyping(operator: "+" | "-" | "*" | "/" | "%", left: Type, right: Type): OperatorTyping {
  if (left.type === "string" || right.type === "string") {
    if (operator === "+" && left.type === "string" && right.type === "string") return ok(STRING, STRING, STRING);
    if (operator === "+") {
      return fail(`cannot add ${typeName(left)} and ${typeName(right)}: convert the number with string() first`);
    }
    return cannot(operator, left, right);
  }
  if (isScalar(left) && isScalar(right)) {
    const t = scalarPair(left, right);
    return ok(t, t, t);
  }
  const lv = vectorSize(left);
  const rv = vectorSize(right);
  const lm = matrixSize(left);
  const rm = matrixSize(right);
  if (lv > 0 && rv > 0) {
    const t = vectorType(Math.max(lv, rv));
    return ok(t, t, t);
  }
  if ((lv > 0 || lm > 0) && isScalar(right)) {
    if (lm > 0 && operator === "%") return cannot(operator, left, right);
    return ok(left, FLOAT, left);
  }
  if (isScalar(left) && (rv > 0 || rm > 0)) {
    if (rm > 0 && operator === "%") return cannot(operator, left, right);
    return ok(FLOAT, right, right);
  }
  if (lm > 0 && rm > 0) {
    if (lm !== rm) return fail(`cannot apply '${operator}' to matrices of different sizes (${typeName(left)}, ${typeName(right)})`);
    if (operator === "+" || operator === "-" || operator === "*") return ok(left, right, left);
    return cannot(operator, left, right);
  }
  if (lv > 0 && rm > 0 && operator === "*") {
    if (lv === rm || (lv === 3 && rm === 4)) return ok(left, right, left);
    return cannot(operator, left, right);
  }
  if (lm > 0 && rv > 0 && operator === "*") {
    return fail(`cannot multiply ${typeName(left)} by ${typeName(right)}: write the vector first (v * m)`);
  }
  return cannot(operator, left, right);
}

function orderingTyping(operator: string, left: Type, right: Type): OperatorTyping {
  if (isScalar(left) && isScalar(right)) {
    const t = scalarPair(left, right);
    return ok(t, t, INT);
  }
  if (left.type === "string" && right.type === "string") return ok(STRING, STRING, INT);
  return cannot(operator, left, right);
}

function equalityTyping(operator: string, left: Type, right: Type): OperatorTyping {
  if (isScalar(left) && isScalar(right)) {
    const t = scalarPair(left, right);
    return ok(t, t, INT);
  }
  if (typeEquals(left, right) && (left.type === "string" || vectorSize(left) > 0 || matrixSize(left) > 0)) {
    return ok(left, right, INT);
  }
  return cannot(operator, left, right);
}

export type UnaryTyping =
  | { readonly type: "ok"; readonly result: Type }
  | { readonly type: "error"; readonly message: string };

/** `-x`, `+x` on numbers, vectors and matrices; `!x` on conditions (int result); `~x` on int. */
export function unaryTyping(operator: "-" | "+" | "!" | "~", operand: Type): UnaryTyping {
  const numeric = isScalar(operand) || vectorSize(operand) > 0 || matrixSize(operand) > 0;
  if ((operator === "-" || operator === "+") && numeric) return { type: "ok", result: operand };
  if (operator === "!" && isCondition(operand)) return { type: "ok", result: INT };
  if (operator === "~" && operand.type === "int") return { type: "ok", result: INT };
  return { type: "error", message: `cannot apply '${operator}' to ${typeName(operand)}` };
}

/** Types a condition (`if`, loops, `!`, `&&`, `||`, `?:`) accepts: nonzero numbers and non-empty strings are true. */
export function isCondition(t: Type): boolean {
  return isScalar(t) || t.type === "string";
}
