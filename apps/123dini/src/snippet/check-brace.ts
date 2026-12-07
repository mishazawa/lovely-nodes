// Brace lists `{1, 2, 3}` as vector and matrix literals. The type is the one the
// context expects when its size fits; otherwise by count: 2, 3, 4 → vector2,
// vector, vector4; 9 → matrix3; 16 → matrix. Rows may be nested
// (`{{1,0},{0,1}}`). Components may be any int or float expression (VEX may
// require constants here: a superset). Array literals come with arrays.
import type { BraceList, Expression } from "./ast.js";
import { convertTo } from "./check-convert.js";
import { checkExpression } from "./check-expression.js";
import { errorExpression, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { TExpr } from "./typed.js";
import { FLOAT, componentCount, isError, isScalar, matrixSize, matrixType, typeName, vectorSize, vectorType, type Type } from "./types.js";

export function checkBraceList(state: CheckState, e: BraceList, expected?: Type): TExpr {
  const flat = flattenRows(e.elements);
  const values = flat.map((element) => checkExpression(state, element));
  if (values.some((value) => isError(value.valueType))) return SILENT_ERROR;
  for (let i = 0; i < values.length; i++) {
    const value = values[i] as TExpr;
    if (!isScalar(value.valueType)) {
      const range = (flat[i] as Expression).range;
      return errorExpression(state, `a vector or matrix literal takes numbers, not ${typeName(value.valueType)} (array literals are not supported yet)`, range);
    }
  }
  const valueType = literalType(values.length, expected);
  if (valueType === undefined) {
    return errorExpression(state, `a list of ${values.length} numbers is not a vector or matrix (array literals are not supported yet)`, e.range);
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
