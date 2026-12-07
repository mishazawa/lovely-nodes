// Constant values of typed expressions: literals, brace lists of literals and
// conversions of them. Attribute declarations take only these. Pure.
import { diag, mresize, resize, splat } from "./runtime-helpers.js";
import type { ConstantValue, TExpr } from "./typed.js";
import { componentCount, isScalar, matrixSize, vectorSize, type Type } from "./types.js";

/** The value of `e` if it is a constant, else undefined. */
export function constantValue(e: TExpr): ConstantValue | undefined {
  switch (e.type) {
    case "number":
    case "string":
      return e.value;
    case "default":
      return zeroValue(e.valueType);
    case "construct": {
      const values: number[] = [];
      for (const element of e.elements) {
        const value = constantValue(element);
        if (typeof value !== "number") return undefined;
        values.push(value);
      }
      return values;
    }
    case "convert": {
      const value = constantValue(e.operand);
      return value === undefined ? undefined : convertConstant(value, e.operand.valueType, e.valueType);
    }
    default:
      return undefined;
  }
}

/** The zero of a type: 0, "", or zeros. */
export function zeroValue(t: Type): ConstantValue {
  if (t.type === "string") return "";
  if (isScalar(t)) return 0;
  return new Array<number>(componentCount(t)).fill(0);
}

function convertConstant(value: ConstantValue, from: Type, to: Type): ConstantValue | undefined {
  if (typeof value === "string") return undefined;
  if (typeof value === "number") {
    if (to.type === "float") return value;
    if (to.type === "int") return Math.trunc(value) | 0;
    if (vectorSize(to) > 0) return splat(value, vectorSize(to));
    if (matrixSize(to) > 0) return diag(value, matrixSize(to));
    return undefined;
  }
  if (vectorSize(from) > 0 && vectorSize(to) > 0) return resize(value, vectorSize(to));
  if (matrixSize(from) > 0 && matrixSize(to) > 0) return mresize(value, matrixSize(from), matrixSize(to));
  return undefined;
}

/** Whether `e` is known at compile time: literals, defaults, and lists and conversions of them (array literals take only these). */
export function isConstant(e: TExpr): boolean {
  switch (e.type) {
    case "number":
    case "string":
    case "default":
      return true;
    case "construct":
    case "arrayBuild":
      return e.elements.every(isConstant);
    case "structBuild":
      return e.fields.every(isConstant);
    case "convert":
      return isConstant(e.operand);
    default:
      return false;
  }
}
