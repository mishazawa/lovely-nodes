// Implicit conversions. Operators convert their operands as check-operator.ts
// says; assignment (and initialization) converts the value to the target's type:
// - int → float;
// - float → int truncates, with a warning (VEX allows it and warns);
// - a scalar → a vector of copies (`vector v = 1;` is {1,1,1}) or a matrix with it
//   on the diagonal;
// - a vector to another size (truncated or padded with {0,0,0,1}), a matrix to
//   another size (upper-left block, padded with the identity);
// anything else is an error.
import { errorExpression, reportWarning, SILENT_ERROR, type CheckState } from "./check-state.js";
import { isCondition } from "./check-operator.js";
import type { SourceRange } from "./problems.js";
import type { TExpr } from "./typed.js";
import { isContainer, isError, isScalar, matrixSize, typeEquals, typeName, vectorSize, type Type } from "./types.js";

/** `expression` as type `to`; the caller has decided the conversion is allowed. */
export function convertTo(expression: TExpr, to: Type): TExpr {
  if (typeEquals(expression.valueType, to) || isError(expression.valueType) || isError(to)) return expression;
  if (expression.type === "number" && to.type === "float") return { ...expression, valueType: to };
  if (expression.type === "number" && to.type === "int") {
    return { type: "number", value: Math.trunc(expression.value) | 0, valueType: to };
  }
  return { type: "convert", operand: expression, valueType: to };
}

export type AssignmentConversion = "same" | "convert" | "truncate";

/** How a value of type `from` is assigned to a place of type `to`, or undefined if it cannot be. */
export function assignmentConversion(from: Type, to: Type): AssignmentConversion | undefined {
  if (typeEquals(from, to)) return "same";
  if (from.type === "float" && to.type === "int") return "truncate";
  if (from.type === "int" && to.type === "float") return "convert";
  if (isScalar(from) && (vectorSize(to) > 0 || matrixSize(to) > 0)) return "convert";
  if (vectorSize(from) > 0 && vectorSize(to) > 0) return "convert";
  if (matrixSize(from) > 0 && matrixSize(to) > 0) return "convert";
  return undefined;
}

/** `expression` converted for assignment to `to`, reporting a problem when it cannot be or truncates. */
export function convertForAssignment(state: CheckState, expression: TExpr, to: Type, range: SourceRange): TExpr {
  if (isError(expression.valueType) || isError(to)) return SILENT_ERROR;
  const how = assignmentConversion(expression.valueType, to);
  if (how === undefined) {
    return errorExpression(state, `cannot assign ${typeName(expression.valueType)} to ${typeName(to)}`, range);
  }
  if (how === "truncate") reportWarning(state, "float value truncated to int", range);
  return convertTo(expression, to);
}

/** `expression` as a condition: an int, float or string; anything else is an error. */
export function checkCondition(state: CheckState, expression: TExpr, range: SourceRange): TExpr {
  if (isError(expression.valueType) || isCondition(expression.valueType)) return expression;
  return errorExpression(state, `a condition must be int, float or string, not ${typeName(expression.valueType)}`, range);
}

/**
 * `expression` as a value to store (in a variable, an array element, a dict
 * entry, a struct member): an array, dict or struct that may still belong to something else is copied, so
 * every variable owns its containers and can change them in place. New values
 * (literals, `array()`, slices, results of calls) are stored as they are: a
 * function in the table must return a new array or dict, never one of its
 * arguments.
 */
export function owned(expression: TExpr): TExpr {
  if (!isContainer(expression.valueType) || isNew(expression)) return expression;
  return { type: "copy", operand: expression, valueType: expression.valueType };
}

function isNew(e: TExpr): boolean {
  switch (e.type) {
    case "arrayBuild":
    case "default":
    case "call":
    case "refCall":
    case "userCall":
    case "structBuild":
    case "copy":
      return true;
    case "slice":
      // A slice shares the elements: a dict element must still be copied.
      return e.valueType.type === "array" && e.valueType.element.type !== "dict";
    default:
      return false;
  }
}
