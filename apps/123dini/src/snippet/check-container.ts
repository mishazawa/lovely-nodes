// Reading from containers: `a[i]` and `a[s:e:step]` on arrays, `s[i]` and
// `s[s:e:step]` on strings (UTF-8 bytes), `d["key"]` on dicts. Array and string
// indexes are ints (a float is truncated with a warning) and never out of range at
// compile time: out-of-range reads give the zero at run time. A dict entry has no
// static type, so a read takes the type its context expects (an assignment
// target, a function-style cast such as `int(d["key"])`) and is an error without
// one.
import type { Expression, Slice } from "./ast.js";
import { checkExpression, checkIntExpression } from "./check-expression.js";
import { errorExpression, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { SourceRange } from "./problems.js";
import type { TExpr } from "./typed.js";
import { STRING, isDictValueType, isError, typeName, type Type } from "./types.js";

/** Array, string and dict types: what this file indexes (vectors and matrices are check-member.ts's). */
export function isIndexedContainer(t: Type): boolean {
  return t.type === "array" || t.type === "string" || t.type === "dict";
}

export const AMBIGUOUS_DICT_READ = 'ambiguous type: cast the read, e.g. int(d["key"])';

/** `object[index]` for an array, string or dict `object`. */
export function checkContainerRead(
  state: CheckState,
  object: TExpr,
  index: Expression,
  range: SourceRange,
  expected?: Type,
): TExpr {
  const t = object.valueType;
  if (t.type === "dict") {
    const key = checkDictKey(state, index);
    if (isError(key.valueType)) return SILENT_ERROR;
    if (expected === undefined || isError(expected)) return errorExpression(state, AMBIGUOUS_DICT_READ, range);
    if (!isDictValueType(expected)) return errorExpression(state, `a dict cannot hold ${typeName(expected)}`, range);
    return { type: "dictGet", object, key, valueType: expected };
  }
  const i = checkIntExpression(state, index, "an index");
  if (isError(i.valueType)) return SILENT_ERROR;
  const valueType = t.type === "array" ? t.element : STRING;
  return { type: "element", object, index: i, valueType };
}

/** A dict key: a string expression. */
export function checkDictKey(state: CheckState, key: Expression): TExpr {
  const value = checkExpression(state, key);
  if (isError(value.valueType) || value.valueType.type === "string") return value;
  return errorExpression(state, `dict keys are strings, not ${typeName(value.valueType)}`, key.range);
}

/** `object[start:end:step]` on an array or a string; each part an int, each optional. */
export function checkSlice(state: CheckState, e: Slice): TExpr {
  const object = checkExpression(state, e.object);
  const part = (x: Expression | null, what: string): TExpr | null => (x === null ? null : checkIntExpression(state, x, what));
  const start = part(e.start, "a slice start");
  const end = part(e.end, "a slice end");
  const step = part(e.step, "a slice step");
  if ([object, start, end, step].some((x) => x !== null && isError(x.valueType))) return SILENT_ERROR;
  const t = object.valueType;
  if (t.type !== "array" && t.type !== "string") return errorExpression(state, `cannot slice ${typeName(t)}`, e.range);
  return { type: "slice", object, start, end, step, valueType: t };
}
