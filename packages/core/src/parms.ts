import type { CommandError } from "./command-error.js";
import type { ParmValue } from "./graph.js";
import type { NodeType, ParmKind } from "./node-type.js";

export function isValueOfKind(value: ParmValue, kind: ParmKind): boolean {
  switch (kind) {
    case "int":
      return Number.isInteger(value);
    case "float":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
    case "menu":
      return typeof value === "string";
    case "toggle":
      return typeof value === "boolean";
  }
}

/**
 * Every parm the type declares, filled from its defaults and then from `overrides`.
 * Refuses an override the type does not declare or of the wrong kind.
 */
export function fillParms(
  nodeType: NodeType,
  overrides: Readonly<Record<string, ParmValue>>,
): { ok: true; parms: Record<string, ParmValue> } | { ok: false; error: CommandError } {
  const parms: Record<string, ParmValue> = {};
  for (const template of nodeType.parms) parms[template.name] = template.default;

  for (const [name, value] of Object.entries(overrides)) {
    const template = nodeType.parms.find((parm) => parm.name === name);
    if (template === undefined) {
      return { ok: false, error: { type: "undeclared-parm", nodeType: nodeType.type, parm: name } };
    }
    if (!isValueOfKind(value, template.type)) {
      return { ok: false, error: { type: "wrong-parm-kind", parm: name, expected: template.type } };
    }
    parms[name] = value;
  }
  return { ok: true, parms };
}
