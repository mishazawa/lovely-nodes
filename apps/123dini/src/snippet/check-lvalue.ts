// Places that can be written, and the expressions that write them: `=`, the
// compound assignments, `++`/`--`. A place is a local, a bound attribute, or one
// component (or matrix row) of either: `@P.y`, `v[i]`, `m[1][2]`. Writing several
// components at once (`v.xy = …`), a matrix member, a const local or a read-only
// binding is an error.
import type { Assignment, BinaryOperator, Expression, Update } from "./ast.js";
import { bindingRoot, useBinding } from "./check-binding.js";
import { convertForAssignment, convertTo } from "./check-convert.js";
import { checkExpression } from "./check-expression.js";
import { checkIndexPart, swizzleComponents } from "./check-member.js";
import { binaryTyping } from "./check-operator.js";
import { errorExpression, lookupLocal, reportError, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { TExpr, TLValue } from "./typed.js";
import { FLOAT, INT, isError, matrixSize, typeName, vectorSize } from "./types.js";

/** The place `e` names, or undefined after a reported problem. `reads`: the write also reads the old value. */
export function checkLValue(state: CheckState, e: Expression, reads: boolean): TLValue | undefined {
  switch (e.type) {
    case "Identifier": {
      const local = lookupLocal(state, e.name);
      if (local === undefined) return fail(state, `'${e.name}' is not declared`, e);
      if (local.isConst) return fail(state, `cannot assign to const '${e.name}'`, e);
      return { root: { type: "local", name: local.jsName, valueType: local.valueType }, part: null, valueType: local.valueType };
    }
    case "Binding": {
      const root = bindingRoot(useBinding(state, e, { read: reads, write: true }));
      return root === undefined ? undefined : { root, part: null, valueType: root.valueType };
    }
    case "Member":
      return memberLValue(state, e.object, e.name, e);
    case "Index": {
      const base = checkLValue(state, e.object, true);
      if (base === undefined) {
        checkExpression(state, e.index);
        return undefined;
      }
      const part = checkIndexPart(state, base.valueType, e.index, e.range);
      if (part === undefined) return undefined;
      return { root: base.root, part: { offset: addOffsets(base, part.offset), width: part.width }, valueType: part.valueType };
    }
    default:
      checkExpression(state, e);
      return fail(state, "cannot assign to this expression", e);
  }
}

function memberLValue(state: CheckState, object: Expression, name: string, e: Expression): TLValue | undefined {
  const base = checkLValue(state, object, true);
  if (base === undefined) return undefined;
  if (matrixSize(base.valueType) > 0) return fail(state, `matrix members such as '.${name}' are read-only; index the matrix instead`, e);
  const size = vectorSize(base.valueType);
  if (size === 0) return fail(state, `'.${name}' is not a member of ${typeName(base.valueType)}`, e);
  const components = swizzleComponents(name, size);
  if (typeof components === "string") return fail(state, components, e);
  if (components.length > 1) {
    return fail(state, `cannot assign to the swizzle '.${name}' of several components; assign each component`, e);
  }
  const offset: TExpr = { type: "number", value: components[0] as number, valueType: INT };
  return { root: base.root, part: { offset: addOffsets(base, offset), width: 1 }, valueType: FLOAT };
}

/** The flat offset of a part inside a part (`m[i][j]`, `m[i].y`). */
function addOffsets(base: TLValue, offset: TExpr): TExpr {
  if (base.part === null) return offset;
  const outer = base.part.offset;
  if (outer.type === "number" && offset.type === "number") return { type: "number", value: outer.value + offset.value, valueType: INT };
  return { type: "binary", operator: "+", left: outer, right: offset, valueType: INT };
}

function fail(state: CheckState, message: string, e: Expression): undefined {
  reportError(state, message, e.range);
  return undefined;
}

export function checkAssignment(state: CheckState, e: Assignment): TExpr {
  const compound = e.operator !== "=";
  const target = checkLValue(state, e.target, compound);
  if (target === undefined) {
    checkExpression(state, e.value);
    return SILENT_ERROR;
  }
  if (!compound) {
    const value = checkExpression(state, e.value, target.valueType);
    const converted = convertForAssignment(state, value, target.valueType, e.value.range);
    if (isError(converted.valueType)) return SILENT_ERROR;
    return { type: "assign", target, value: converted, result: "new", valueType: target.valueType };
  }
  const operator = e.operator.slice(0, -1) as BinaryOperator;
  const right = checkExpression(state, e.value);
  if (isError(right.valueType) || isError(target.valueType)) return SILENT_ERROR;
  const typing = binaryTyping(operator, target.valueType, right.valueType);
  if (typing.type === "error") return errorExpression(state, typing.message, e.range);
  const combined: TExpr = {
    type: "binary",
    operator,
    left: convertTo({ type: "current", valueType: target.valueType }, typing.left),
    right: convertTo(right, typing.right),
    valueType: typing.result,
  };
  const value = convertForAssignment(state, combined, target.valueType, e.range);
  if (isError(value.valueType)) return SILENT_ERROR;
  return { type: "assign", target, value, result: "new", valueType: target.valueType };
}

/** `++x`, `x--`: int and float places only. */
export function checkUpdate(state: CheckState, e: Update): TExpr {
  const target = checkLValue(state, e.operand, true);
  if (target === undefined || isError(target.valueType)) return SILENT_ERROR;
  const t = target.valueType;
  if (t.type !== "int" && t.type !== "float") {
    return errorExpression(state, `cannot apply '${e.operator}' to ${typeName(t)}`, e.range);
  }
  const value: TExpr = {
    type: "binary",
    operator: e.operator === "++" ? "+" : "-",
    left: { type: "current", valueType: t },
    right: { type: "number", value: 1, valueType: t },
    valueType: t,
  };
  return { type: "assign", target, value, result: e.prefix ? "new" : "old", valueType: t };
}
