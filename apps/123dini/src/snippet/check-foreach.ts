// `foreach` (SideFX `vex/statement`, `vex/arrays`, `vex/strings`):
//   foreach (value; iterable)            foreach (T value; iterable)
//   foreach (index, value; iterable)     foreach (int index; T value; iterable)
// over an array (its elements; a literal `{1, 2, 3}` here is an array, not a
// vector) or a string (each byte offset: the character
// starting there, or ""). The value is a copy (ADR 0002): writing it does not
// change the array. A typed variable is declared for the loop. An untyped name
// already declared in scope is assigned (with the usual conversion); one not
// declared yet is declared for the loop with the element's type (or int for the
// index) — `// houdini-check`.
import type { Foreach, ForeachVariable, Statement } from "./ast.js";
import { checkListAsArray } from "./check-array.js";
import { convertForAssignment, owned } from "./check-convert.js";
import { checkExpression } from "./check-expression.js";
import { declareLocal, inScope, lookupLocal, reportError, type CheckState } from "./check-state.js";
import type { TExpr, TForeachVariable, TStatement } from "./typed.js";
import { ERROR, INT, STRING, arrayOf, isArrayElementType, isError, typeFromName, typeName, type Type } from "./types.js";

const EMPTY: TStatement = { type: "empty" };

export function checkForeach(
  state: CheckState,
  s: Foreach,
  loopBody: (state: CheckState, body: Statement) => TStatement,
): TStatement {
  const iterable = s.iterable.type === "BraceList" ? checkListAsArray(state, s.iterable) : checkExpression(state, s.iterable);
  const t = iterable.valueType;
  let element: Type = ERROR;
  if (t.type === "array") element = t.element;
  else if (t.type === "string") element = STRING;
  else if (!isError(t)) reportError(state, `foreach needs an array or a string, not ${typeName(t)}`, s.iterable.range);
  return inScope(state, () => {
    const index = s.index === null ? null : foreachVariable(state, s.index, INT);
    const value = foreachVariable(state, s.value, element);
    const body = loopBody(state, s.body);
    if (isError(element) || index === undefined || value === undefined) return EMPTY;
    return { type: "foreach", over: t.type === "string" ? "string" : "array", iterable: owned(iterable), index, value, body };
  });
}

/** The local a foreach variable sets and the value it gets from `from` (the element or the index); undefined after a problem. */
function foreachVariable(state: CheckState, v: ForeachVariable, from: Type): TForeachVariable | undefined {
  const current: TExpr = { type: "current", valueType: from };
  if (v.valueType === null) {
    const existing = lookupLocal(state, v.name);
    if (existing === undefined) {
      const local = declareLocal(state, v.name, from, false, v.range);
      return isError(from) ? undefined : { name: local.jsName, declare: true, value: owned(current) };
    }
    if (existing.isConst) {
      reportError(state, `cannot assign to const '${v.name}'`, v.range);
      return undefined;
    }
    if (isError(from)) return undefined;
    const value = convertForAssignment(state, current, existing.valueType, v.range);
    return isError(value.valueType) ? undefined : { name: existing.jsName, declare: false, value: owned(value) };
  }
  const named = typeFromName(v.valueType.name);
  let t: Type = ERROR;
  if (named === undefined || named.type === "void" || (v.valueType.isArray && !isArrayElementType(named))) {
    reportError(state, `cannot declare a foreach variable of type '${v.valueType.name}${v.valueType.isArray ? "[]" : ""}'`, v.valueType.range);
  } else {
    t = v.valueType.isArray ? arrayOf(named) : named;
  }
  const local = declareLocal(state, v.name, t, false, v.range);
  if (isError(t) || isError(from)) return undefined;
  const value = convertForAssignment(state, current, t, v.range);
  return isError(value.valueType) ? undefined : { name: local.jsName, declare: true, value: owned(value) };
}
