// Components of vectors and matrices: swizzles `.x .xy .zyx` (letters x y z w,
// r g b a, and u v on vector2), matrix members `.xx … .ww` (read-only), and
// indexing `v[i]` (a float) and `m[i]` (a row, a vector). A constant index out of
// range is an error; a computed one is clamped at run time. Arrays, strings and
// dicts are indexed by check-container.ts.
import type { Expression, Index, Member } from "./ast.js";
import { checkContainerRead, isIndexedContainer } from "./check-container.js";
import { checkFieldRead } from "./check-struct.js";
import { checkExpression, checkIntExpression } from "./check-expression.js";
import { errorExpression, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { SourceRange } from "./problems.js";
import type { TExpr } from "./typed.js";
import { FLOAT, INT, isError, matrixSize, matrixType, typeName, vectorSize, vectorType, type Type } from "./types.js";

const LETTERS: Readonly<Record<string, number>> = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const UV_LETTERS: Readonly<Record<string, number>> = { u: 0, v: 1 };

/** The component indexes `name` selects from a vector of `size`, or a message. */
export function swizzleComponents(name: string, size: number): number[] | string {
  if (name.length > 4) return `swizzle '.${name}' has more than 4 components`;
  const components: number[] = [];
  for (const letter of name) {
    const index = Object.hasOwn(LETTERS, letter) ? LETTERS[letter] : size === 2 && Object.hasOwn(UV_LETTERS, letter) ? UV_LETTERS[letter] : undefined;
    if (index === undefined) return `'.${name}' is not a component of ${typeName(vectorType(size))}`;
    if (index >= size) return `'.${letter}' is out of range for ${typeName(vectorType(size))}`;
    components.push(index);
  }
  return components;
}

/** The flat offset of a matrix member `.xy` (row x, column y) in a matrix of `size`, or a message. */
function matrixMemberOffset(name: string, size: number): number | string {
  const row = name.length === 2 ? "xyzw".indexOf(name.charAt(0)) : -1;
  const col = name.length === 2 ? "xyzw".indexOf(name.charAt(1)) : -1;
  if (row < 0 || col < 0 || row >= size || col >= size) return `'.${name}' is not a member of ${typeName(matrixType(size))}`;
  return row * size + col;
}

const constant = (value: number): TExpr => ({ type: "number", value, valueType: INT });

export function checkMemberRead(state: CheckState, e: Member): TExpr {
  const object = checkExpression(state, e.object);
  if (isError(object.valueType)) return SILENT_ERROR;
  const vsize = vectorSize(object.valueType);
  if (vsize > 0) {
    const components = swizzleComponents(e.name, vsize);
    if (typeof components === "string") return errorExpression(state, components, e.nameRange);
    if (components.length === 1) {
      return { type: "component", object, offset: constant(components[0] as number), width: 1, valueType: FLOAT };
    }
    return { type: "swizzle", object, components, valueType: vectorType(components.length) };
  }
  if (object.valueType.type === "struct") return checkFieldRead(state, object, e.name, e.nameRange);
  const msize = matrixSize(object.valueType);
  if (msize > 0) {
    const offset = matrixMemberOffset(e.name, msize);
    if (typeof offset === "string") return errorExpression(state, offset, e.nameRange);
    return { type: "component", object, offset: constant(offset), width: 1, valueType: FLOAT };
  }
  return errorExpression(state, `'.${e.name}' is not a member of ${typeName(object.valueType)}`, e.nameRange);
}

/** What indexing a value of `objectType` selects: the flat offset expression, the width, the result type. */
export type IndexPart = { readonly offset: TExpr; readonly width: number; readonly valueType: Type };

/** Checks the index of `object[index]` for an object of `objectType`; undefined after a reported problem. */
export function checkIndexPart(
  state: CheckState,
  objectType: Type,
  index: Expression,
  range: SourceRange,
): IndexPart | undefined {
  const vsize = vectorSize(objectType);
  const msize = matrixSize(objectType);
  if (vsize === 0 && msize === 0) {
    errorExpression(state, `cannot index ${typeName(objectType)}`, range);
    checkExpression(state, index);
    return undefined;
  }
  const count = vsize > 0 ? vsize : msize;
  const width = vsize > 0 ? 1 : msize;
  const valueType = vsize > 0 ? FLOAT : vectorType(msize);
  const i = checkIntExpression(state, index, "an index");
  if (isError(i.valueType)) return undefined;
  if (i.type === "number") {
    if (i.value < 0 || i.value >= count) {
      errorExpression(state, `index ${i.value} is out of range for ${typeName(objectType)} (0 to ${count - 1})`, index.range);
      return undefined;
    }
    return { offset: constant(i.value * width), width, valueType };
  }
  const clamped: TExpr = { type: "clamp", operand: i, size: count, valueType: INT };
  const offset: TExpr =
    width === 1 ? clamped : { type: "binary", operator: "*", left: clamped, right: constant(width), valueType: INT };
  return { offset, width, valueType };
}

export function checkIndexRead(state: CheckState, e: Index, expected?: Type): TExpr {
  const object = checkExpression(state, e.object);
  if (isError(object.valueType)) {
    checkExpression(state, e.index);
    return SILENT_ERROR;
  }
  if (isIndexedContainer(object.valueType)) return checkContainerRead(state, object, e.index, e.range, expected);
  const part = checkIndexPart(state, object.valueType, e.index, e.range);
  if (part === undefined) return SILENT_ERROR;
  return { type: "component", object, offset: part.offset, width: part.width, valueType: part.valueType };
}
