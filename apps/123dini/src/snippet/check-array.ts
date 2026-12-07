// Building arrays: literals `{…}` and `array(…)` (SideFX `vex/arrays`).
// - A literal is built from constants only ("cannot include variables"); its
//   type is the array type the context expects (`vector a[] = {1, 2, 3}`, each
//   scalar becoming a vector of copies), else the common type of its elements
//   when it cannot be a vector or matrix (`{1, 2, 3, 4, 5}` is an int[]).
// - `array(a, b, …)` is built at run time from any expressions; its element type
//   is the expected array's, else the common type of the arguments (int and float
//   → float, scalars and vectors → the vector, vectors → the largest).
//   `vector(array(…))` asks for a vector[] (a cast chooses the type, as for
//   overloads).
import type { BraceList, Call, Expression } from "./ast.js";
import { checkBraceList } from "./check-brace.js";
import { isConstant } from "./check-constant.js";
import { convertForAssignment, owned } from "./check-convert.js";
import { checkExpression, commonType } from "./check-expression.js";
import { errorExpression, reportError, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { SourceRange } from "./problems.js";
import type { TExpr } from "./typed.js";
import { arrayOf, isArrayElementType, isError, typeName, type ArrayType, type Type } from "./types.js";

/** `{…}` where the context expects `arrayType`. */
export function checkArrayLiteral(state: CheckState, e: BraceList, arrayType: ArrayType): TExpr {
  const element = arrayType.element;
  if (!isArrayElementType(element)) return errorExpression(state, `arrays of ${typeName(element)} are not supported`, e.range);
  const values = e.elements.map((x) => (x.type === "BraceList" ? checkBraceList(state, x, element) : checkExpression(state, x, element)));
  return literalFromValues(state, values, e.elements, arrayType);
}

/** `{…}` read as an array whatever its count (the iterable of `foreach`): the common type of its elements. */
export function checkListAsArray(state: CheckState, e: BraceList): TExpr {
  if (e.elements.length === 0) return errorExpression(state, "an empty {} needs a type from its context (an array or a dict)", e.range);
  const values = e.elements.map((x) => checkExpression(state, x));
  return inferArrayLiteral(state, values, e.elements, e.range);
}

/** `{…}` that is not a vector or matrix and has no expected type: an array of the elements' common type. */
export function inferArrayLiteral(state: CheckState, values: readonly TExpr[], nodes: readonly Expression[], range: SourceRange): TExpr {
  if (values.some((value) => isError(value.valueType))) return SILENT_ERROR;
  const element = commonElementType(values);
  if (element === undefined) {
    const types = [...new Set(values.map((value) => typeName(value.valueType)))].join(", ");
    return errorExpression(state, `the elements of this list have no common type (${types})`, range);
  }
  return literalFromValues(state, values, nodes, arrayOf(element));
}

function literalFromValues(state: CheckState, values: readonly TExpr[], nodes: readonly Expression[], arrayType: ArrayType): TExpr {
  const elements: TExpr[] = [];
  let failed = false;
  values.forEach((value, i) => {
    const node = nodes[i] as Expression;
    const converted = convertForAssignment(state, value, arrayType.element, node.range);
    if (isError(converted.valueType)) {
      failed = true;
    } else if (!isConstant(converted)) {
      reportError(state, "array literal must be constant; use array()", node.range);
      failed = true;
    }
    elements.push(converted);
  });
  return failed ? SILENT_ERROR : { type: "arrayBuild", elements, valueType: arrayType };
}

/** The type every value converts to as an array element, or undefined. */
function commonElementType(values: readonly TExpr[]): Type | undefined {
  let common: Type | undefined = values[0]?.valueType;
  for (const value of values) {
    if (common === undefined) return undefined;
    common = commonType(common, value.valueType);
  }
  return common !== undefined && isArrayElementType(common) ? common : undefined;
}

/** `array(…)`; `expected` is the type the context wants (an array type, or the element type of a cast). */
export function checkArrayCall(state: CheckState, e: Call, expected?: Type): TExpr {
  const wanted = expected?.type === "array" ? expected.element : undefined;
  const args = e.args.map((arg) => checkExpression(state, arg, wanted));
  if (args.some((arg) => isError(arg.valueType))) return SILENT_ERROR;
  let element = wanted;
  if (element === undefined) {
    if (args.length === 0) {
      return errorExpression(state, "array() with no arguments needs a type from its context, e.g. int a[] = array();", e.range);
    }
    element = commonElementType(args);
    if (element === undefined) {
      const types = args.map((arg) => typeName(arg.valueType)).join(", ");
      return errorExpression(state, `the arguments of array() have no common type (${types})`, e.range);
    }
  }
  if (!isArrayElementType(element)) return errorExpression(state, `arrays of ${typeName(element)} are not supported`, e.range);
  const elements: TExpr[] = [];
  for (let i = 0; i < args.length; i++) {
    const converted = convertForAssignment(state, args[i] as TExpr, element, (e.args[i] as Expression).range);
    if (isError(converted.valueType)) return SILENT_ERROR;
    elements.push(owned(converted));
  }
  return { type: "arrayBuild", elements, valueType: arrayOf(element) };
}
