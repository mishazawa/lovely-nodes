// Brace lists `{1, 2, 3}` as vector and matrix literals. The type is the one the
// context expects when its size fits; otherwise by count: 2, 3, 4 → vector2,
// vector, vector4; 9 → matrix3; 16 → matrix. Rows may be nested
// (`{{1,0},{0,1}}`). Components may be any int or float expression (VEX may
// require constants here: a superset). Where the context expects an array, or the
// list cannot be a vector or matrix, it is an array literal (check-array.ts);
// where it expects a dict, only `{}` is allowed.
import type { BraceList, Expression } from "./ast.js";
import { checkArrayLiteral, inferArrayLiteral } from "./check-array.js";
import { convertTo } from "./check-convert.js";
import { checkStructBrace } from "./check-struct.js";
import { checkExpression } from "./check-expression.js";
import { errorExpression, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { TExpr } from "./typed.js";
import { DICT, FLOAT, componentCount, isError, isScalar, matrixSize, matrixType, vectorSize, vectorType, type Type } from "./types.js";

export function checkBraceList(state: CheckState, e: BraceList, expected?: Type): TExpr {
  if (expected?.type === "array") return checkArrayLiteral(state, e, expected);
  if (expected?.type === "struct") {
    const info = state.structs.get(expected.name);
    if (info !== undefined) return checkStructBrace(state, info, e);
  }
  if (expected?.type === "dict") {
    if (e.elements.length === 0) return { type: "default", valueType: DICT };
    return errorExpression(state, "a dict literal can only be empty: {}", e.range);
  }
  if (e.elements.length === 0) return errorExpression(state, "an empty {} needs a type from its context (an array or a dict)", e.range);
  const nested = e.elements.every((element) => element.type === "BraceList");
  if (nested) {
    const count = e.elements.reduce((sum, element) => sum + (element.type === "BraceList" ? element.elements.length : 1), 0);
    if (literalType(count, expected) === undefined) {
      const rows = e.elements.map((element) => checkExpression(state, element));
      return inferArrayLiteral(state, rows, e.elements, e.range);
    }
  }
  const flat = flattenRows(e.elements);
  const values = flat.map((element) => checkExpression(state, element));
  if (values.some((value) => isError(value.valueType))) return SILENT_ERROR;
  const valueType = literalType(values.length, expected);
  if (valueType === undefined || !values.every((value) => isScalar(value.valueType))) {
    return inferArrayLiteral(state, values, flat, e.range);
  }
  return { type: "construct", elements: values.map((value) => convertTo(value, FLOAT)), valueType };
}

/** `{{a,b},{c,d}}` → `[a, b, c, d]`; a flat list as it is. */
function flattenRows(elements: readonly Expression[]): readonly Expression[] {
  if (elements.length === 0 || !elements.every((element) => element.type === "BraceList")) return elements;
  return elements.flatMap((element) => (element.type === "BraceList" ? element.elements : [element]));
}

function literalType(count: number, expected?: Type): Type | undefined {
  if (expected !== undefined && (vectorSize(expected) > 0 || matrixSize(expected) > 0) && componentCount(expected) === count) {
    return expected;
  }
  if (count >= 2 && count <= 4) return vectorType(count);
  if (count === 9) return matrixType(3);
  if (count === 16) return matrixType(4);
  return undefined;
}
