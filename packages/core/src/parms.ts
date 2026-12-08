import type { CommandError } from "./command-error.js";
import { isExpression, type ParmValue } from "./graph.js";
import { declaredParm, declaredParms, isValidCount } from "./declared-parms.js";
import { outOfHardRange, outOfRangeFields } from "./hard-range.js";
import { holdsValue, type NodeType, type ParmKind } from "./node-type.js";
import { isFixedParm } from "./subnet.js";

/** Whether `value` is a plain value of `kind`; an expression is of no kind. */
export function isValueOfKind(value: ParmValue, kind: ParmKind): boolean {
  if (isExpression(value)) return false;
  switch (kind) {
    case "int":
      return Number.isInteger(value);
    case "float":
    case "color":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
    case "menu":
    case "node":
      return typeof value === "string";
    case "toggle":
      return typeof value === "boolean";
    case "button":
    case "multi":
    case "folder":
    case "ramp":
      return false;
  }
}

/**
 * Every parm the type declares, filled from its defaults and then from `overrides`;
 * a button holds nothing, so it gets no entry. Refuses an override the type does
 * not declare, of the wrong kind, past a locked end of its range (ADR 0035), or
 * for a button. An expression
 * fits any kind, except on a parm fixed at creation, which needs a plain value.
 */
export function fillParms(
  nodeType: NodeType,
  overrides: Readonly<Record<string, ParmValue>>,
): { ok: true; parms: Record<string, ParmValue> } | { ok: false; error: CommandError } {
  const parms: Record<string, ParmValue> = {};
  // The overrides' counts decide how many multiparm instances there are (ADR 0029).
  for (const declared of declaredParms(nodeType, overrides)) {
    if (holdsValue(declared.template)) parms[declared.template.name] = declared.template.default;
  }

  for (const [name, value] of Object.entries(overrides)) {
    const declared = declaredParm(nodeType, overrides, name);
    if (declared === undefined) {
      return { ok: false, error: { type: "undeclared-parm", nodeType: nodeType.type, parm: name } };
    }
    const template = declared.template;
    if (!holdsValue(template)) return { ok: false, error: { type: "parm-is-button", parm: name } };
    if (declared.countOf !== null && !isValidCount(value)) {
      return isExpression(value)
        ? { ok: false, error: { type: "wrong-parm-kind", parm: name, expected: "int" } }
        : { ok: false, error: { type: "parm-out-of-range", parm: name, value: Number(value), min: 0 } };
    }
    const fits = isExpression(value) ? !isFixedParm(nodeType.type, name) : isValueOfKind(value, template.type);
    if (!fits) {
      return { ok: false, error: { type: "wrong-parm-kind", parm: name, expected: template.type } };
    }
    if (typeof value === "number" && outOfHardRange(template, value)) {
      return { ok: false, error: { type: "parm-out-of-range", ...outOfRangeFields(template, value) } };
    }
    parms[name] = value;
  }
  return { ok: true, parms };
}
