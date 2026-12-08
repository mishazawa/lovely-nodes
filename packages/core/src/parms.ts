import type { CommandError } from "./command-error.js";
import { isExpression, type ParmValue } from "./graph.js";
import { holdsValue, type NodeType, type ParmKind } from "./node-type.js";
import { isFixedParm } from "./subnet.js";

/** Whether `value` is a plain value of `kind`; an expression is of no kind. */
export function isValueOfKind(value: ParmValue, kind: ParmKind): boolean {
  if (isExpression(value)) return false;
  switch (kind) {
    case "int":
      return Number.isInteger(value);
    case "float":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
    case "menu":
    case "node":
      return typeof value === "string";
    case "toggle":
      return typeof value === "boolean";
    case "button":
      return false;
  }
}

/**
 * Every parm the type declares, filled from its defaults and then from `overrides`;
 * a button holds nothing, so it gets no entry. Refuses an override the type does
 * not declare, of the wrong kind, or for a button. An expression
 * fits any kind, except on a parm fixed at creation, which needs a plain value.
 */
export function fillParms(
  nodeType: NodeType,
  overrides: Readonly<Record<string, ParmValue>>,
): { ok: true; parms: Record<string, ParmValue> } | { ok: false; error: CommandError } {
  const parms: Record<string, ParmValue> = {};
  for (const template of nodeType.parms) {
    if (holdsValue(template)) parms[template.name] = template.default;
  }

  for (const [name, value] of Object.entries(overrides)) {
    const template = nodeType.parms.find((parm) => parm.name === name);
    if (template === undefined) {
      return { ok: false, error: { type: "undeclared-parm", nodeType: nodeType.type, parm: name } };
    }
    if (!holdsValue(template)) return { ok: false, error: { type: "parm-is-button", parm: name } };
    const fits = isExpression(value) ? !isFixedParm(nodeType.type, name) : isValueOfKind(value, template.type);
    if (!fits) {
      return { ok: false, error: { type: "wrong-parm-kind", parm: name, expected: template.type } };
    }
    parms[name] = value;
  }
  return { ok: true, parms };
}
