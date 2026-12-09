// Expressions: AST → typed expression. `expected` is the type the context wants
// (an assignment target, a function-style cast around a call); it only breaks
// ties (overloads by return type, the type of a brace list), it never converts.
import type { Binary, Conditional, Expression, IntLiteral, Logical, Unary } from "./ast.js";
import { useBinding } from "./check-binding.js";
import { checkBraceList } from "./check-brace.js";
import { checkCall, checkCast } from "./check-call.js";
import { checkSlice } from "./check-container.js";
import { checkMethodCall, thisMember } from "./check-struct.js";
import { checkCondition, convertTo } from "./check-convert.js";
import { checkAssignment, checkUpdate } from "./check-lvalue.js";
import { checkIndexRead, checkMemberRead } from "./check-member.js";
import { binaryTyping, unaryTyping } from "./check-operator.js";
import { errorExpression, lookupLocal, reportWarning, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { TExpr } from "./typed.js";
import { FLOAT, INT, STRING, isError, isScalar, typeEquals, typeName, vectorSize, vectorType, type Type } from "./types.js";

const INT_MAX = 0x7fffffff;
const UINT_MAX = 0xffffffff;

export function checkExpression(state: CheckState, e: Expression, expected?: Type): TExpr {
  switch (e.type) {
    case "IntLiteral":
      return checkIntLiteral(state, e, false);
    case "FloatLiteral":
      return { type: "number", value: e.value, valueType: FLOAT };
    case "StringLiteral":
      return { type: "string", value: e.value, valueType: STRING };
    case "Identifier": {
      const local = lookupLocal(state, e.name);
      if (local !== undefined) return { type: "local", name: local.jsName, valueType: local.valueType };
      const member = thisMember(state, e.name);
      if (member !== undefined) return { type: "field", object: member.local, field: e.name, valueType: member.field.valueType };
      return errorExpression(state, `'${e.name}' is not declared`, e.range);
    }
    case "Binding":
      return useBinding(state, e, { read: true, write: false });
    case "Unary":
      return checkUnary(state, e, expected);
    case "Update":
      return checkUpdate(state, e);
    case "Binary":
      return checkBinary(state, e, expected);
    case "Logical":
      return checkLogical(state, e);
    case "Assignment":
      return checkAssignment(state, e);
    case "Conditional":
      return checkConditional(state, e, expected);
    case "Call":
      return checkCall(state, e, expected);
    case "Cast":
      return checkCast(state, e);
    case "Index":
      return checkIndexRead(state, e, expected);
    case "Member":
      return checkMemberRead(state, e);
    case "BraceList":
      return checkBraceList(state, e, expected);
    case "Slice":
      return checkSlice(state, e);
    case "MethodCall":
      return checkMethodCall(state, e, expected);
  }
}

/**
 * VEX ints are 32-bit. Literals up to 0xFFFFFFFF are accepted and wrap (hex and
 * binary silently, decimal with a warning); `-2147483648` is exact.
 */
function checkIntLiteral(state: CheckState, e: IntLiteral, negated: boolean): TExpr {
  const limit = negated ? INT_MAX + 1 : INT_MAX;
  if (e.value > UINT_MAX) return errorExpression(state, `integer literal ${e.text} is out of range (ints are 32-bit)`, e.range);
  if (e.value > limit && !/^0[xXbB]/.test(e.text)) {
    reportWarning(state, `integer literal ${e.text} does not fit in a 32-bit int and wraps`, e.range);
  }
  const value = negated ? -e.value | 0 : e.value | 0;
  return { type: "number", value, valueType: INT };
}

/** Operators whose result has the type of their operands: the context's type passes through them. */
const ARITHMETIC: ReadonlySet<string> = new Set(["*", "/", "%", "+", "-"]);

/**
 * The type an operand of arithmetic is expected to have: the type the context
 * expects of the whole expression, handed down to calls (and the arithmetic and
 * `?:` around them) so that a function overloaded by return type is chosen by
 * where its result ends up: `float n = noise(@P) * 2;` calls the float `noise`.
 * Other operands (literals, brace lists, dict reads) are typed on their own.
 * // houdini-check: SideFX documents the choice for a direct assignment and a
 * function-style cast only.
 */
export function operandExpected(operand: Expression, expected: Type | undefined): Type | undefined {
  if (expected === undefined) return undefined;
  switch (operand.type) {
    case "Call":
    case "MethodCall":
    case "Conditional":
      return expected;
    case "Unary":
      return operand.operator === "-" || operand.operator === "+" ? expected : undefined;
    case "Binary":
      return ARITHMETIC.has(operand.operator) ? expected : undefined;
    default:
      return undefined;
  }
}

function checkUnary(state: CheckState, e: Unary, expected?: Type): TExpr {
  if (e.operator === "-" && e.operand.type === "IntLiteral") return checkIntLiteral(state, e.operand, true);
  if (e.operator === "-" && e.operand.type === "FloatLiteral") {
    return { type: "number", value: -e.operand.value, valueType: FLOAT };
  }
  const passes = e.operator === "-" || e.operator === "+";
  const operand = checkExpression(state, e.operand, passes ? operandExpected(e.operand, expected) : undefined);
  if (isError(operand.valueType)) return SILENT_ERROR;
  const typing = unaryTyping(e.operator, operand.valueType);
  if (typing.type === "error") return errorExpression(state, typing.message, e.range);
  if (e.operator === "+") return operand;
  return { type: "unary", operator: e.operator, operand, valueType: typing.result };
}

function checkBinary(state: CheckState, e: Binary, expected?: Type): TExpr {
  const passed = ARITHMETIC.has(e.operator) ? expected : undefined;
  const left = checkExpression(state, e.left, operandExpected(e.left, passed));
  const right = checkExpression(state, e.right, operandExpected(e.right, passed));
  if (isError(left.valueType) || isError(right.valueType)) return SILENT_ERROR;
  const typing = binaryTyping(e.operator, left.valueType, right.valueType);
  if (typing.type === "error") return errorExpression(state, typing.message, e.range);
  return {
    type: "binary",
    operator: e.operator,
    left: convertTo(left, typing.left),
    right: convertTo(right, typing.right),
    valueType: typing.result,
  };
}

function checkLogical(state: CheckState, e: Logical): TExpr {
  const left = checkCondition(state, checkExpression(state, e.left), e.left.range);
  const right = checkCondition(state, checkExpression(state, e.right), e.right.range);
  if (isError(left.valueType) || isError(right.valueType)) return SILENT_ERROR;
  return { type: "logical", operator: e.operator, left, right, valueType: INT };
}

function checkConditional(state: CheckState, e: Conditional, expected?: Type): TExpr {
  const test = checkCondition(state, checkExpression(state, e.test), e.test.range);
  const consequent = checkExpression(state, e.consequent, expected);
  const alternate = checkExpression(state, e.alternate, expected);
  if (isError(test.valueType) || isError(consequent.valueType) || isError(alternate.valueType)) return SILENT_ERROR;
  const common = commonType(consequent.valueType, alternate.valueType);
  if (common === undefined) {
    const message = `the branches of '?:' have different types (${typeName(consequent.valueType)} and ${typeName(alternate.valueType)})`;
    return errorExpression(state, message, e.range);
  }
  return {
    type: "conditional",
    test,
    consequent: convertTo(consequent, common),
    alternate: convertTo(alternate, common),
    valueType: common,
  };
}

/** The type both branches of `?:` convert to: equal types, int/float → float, scalar/vector → vector, vectors → the larger. */
export function commonType(a: Type, b: Type): Type | undefined {
  if (typeEquals(a, b)) return a;
  if (isScalar(a) && isScalar(b)) return FLOAT;
  if (isScalar(a) && vectorSize(b) > 0) return b;
  if (vectorSize(a) > 0 && isScalar(b)) return a;
  if (vectorSize(a) > 0 && vectorSize(b) > 0) return vectorType(Math.max(vectorSize(a), vectorSize(b)));
  return undefined;
}

/** An int expression (indexes); a float is truncated with a warning, anything else is an error. */
export function checkIntExpression(state: CheckState, e: Expression, what: string): TExpr {
  const value = checkExpression(state, e);
  if (isError(value.valueType) || value.valueType.type === "int") return value;
  if (value.valueType.type === "float") {
    reportWarning(state, `${what} is a float; it is truncated to int`, e.range);
    return convertTo(value, INT);
  }
  return errorExpression(state, `${what} must be an int, not ${typeName(value.valueType)}`, e.range);
}
