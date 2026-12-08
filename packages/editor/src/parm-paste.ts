import {
  declaredParm,
  getNodeType,
  holdsValue,
  isExpression,
  isFixedParm,
  referencePathBetween,
  referenceTargetPath,
  rewriteNodePath,
  rewriteReferences,
  type Command,
  type Graph,
  type NodeTypeRegistry,
  type ParmValue,
  type Path,
  type ReferenceTarget,
  type ValueParmTemplate,
} from "@lovely-nodes/core";
import { parmFieldText, plainParmValue, sameParmValue } from "./parm-edit.js";

/**
 * What a paste from a copied parm puts in another parm (#251, Houdini's RMB
 * menu on a parm): a reference to the copied parm, relative from the receiving
 * node (`(ch ../box1/sizey)`) or absolute (`(ch /box1/sizey)`), or the value
 * the copied parm holds.
 */
export type ParmPasteKind = "relative-reference" | "absolute-reference" | "value";

/** The value template of parm `parm` of the node at `path`, or null (no node, unknown type, no such parm, a button). */
export function valueTemplateOf(graph: Graph, types: NodeTypeRegistry, path: Path, parm: string): ValueParmTemplate | null {
  const node = graph.nodes[path];
  if (node === undefined) return null;
  const nodeType = getNodeType(types, node.type);
  const template = nodeType === undefined ? undefined : declaredParm(nodeType, node.parms, parm)?.template;
  return template !== undefined && holdsValue(template) ? template : null;
}

/** What parm `parm` of the node at `path` holds: its stored value, else its template's default; null when it has none. */
export function parmValueOf(graph: Graph, types: NodeTypeRegistry, path: Path, parm: string): ParmValue | null {
  const stored = graph.nodes[path]?.parms[parm];
  if (stored !== undefined) return stored;
  return valueTemplateOf(graph, types, path, parm)?.default ?? null;
}

/**
 * The value that pasting `source` as `kind` puts in parm `parm` of the node at
 * `holder`, or null when it cannot be pasted there (no such parm, one fixed at
 * creation, a reference to the parm itself, a value the parm cannot hold).
 * A reference is an expression `(ch path)`, the path written by
 * `referencePathBetween` or `referenceTargetPath`. A value is the copied
 * parm's: an expression is pasted as it is, its references rewritten for the
 * new holder so each keeps its target (as a copy and paste of nodes does), and
 * so is the path of one `node` parm pasted into another (ADR 0030); a
 * plain value is converted to the receiving parm's kind through its text
 * (`3` into a string parm is `"3"`), null when it is no value of that kind.
 */
export function pastedParmValue(
  graph: Graph,
  types: NodeTypeRegistry,
  source: ReferenceTarget,
  holder: Path,
  parm: string,
  kind: ParmPasteKind,
): ParmValue | null {
  const node = graph.nodes[holder];
  const template = valueTemplateOf(graph, types, holder, parm);
  if (node === undefined || template === null || isFixedParm(node.type, parm)) return null;
  switch (kind) {
    case "relative-reference":
    case "absolute-reference": {
      if (source.node === holder && source.parm === parm) return null;
      const path = kind === "relative-reference" ? referencePathBetween(holder, source) : referenceTargetPath(source);
      return { expr: `(ch ${path})` };
    }
    case "value": {
      const value = parmValueOf(graph, types, source.node, source.parm);
      if (value === null) return null;
      if (isExpression(value)) {
        return { expr: rewriteReferences(value.expr, { holderFrom: source.node, holderTo: holder, moved: new Map() }) };
      }
      if (typeof value === "boolean" && template.type === "toggle") return value;
      if (typeof value === "string" && template.type === "string") return value;
      if (typeof value === "string" && template.type === "node") {
        const fromNodeParm = valueTemplateOf(graph, types, source.node, source.parm)?.type === "node";
        return fromNodeParm ? rewriteNodePath(value, { holderFrom: source.node, holderTo: holder, moved: new Map() }) : value;
      }
      return plainParmValue(template, parmFieldText("float", value));
    }
  }
}

/**
 * The plain value parm `parm` of the node at `path` keeps when its expression
 * is deleted (#251): `evaluated`, the host's value of the expression, when it
 * is a value of the parm's kind; else the template's default.
 */
export function valueWithoutExpression(template: ValueParmTemplate, evaluated: ParmValue | undefined): ParmValue {
  if (evaluated === undefined || isExpression(evaluated)) return template.default;
  if (typeof evaluated === "boolean") return template.type === "toggle" ? evaluated : template.default;
  if (typeof evaluated === "string" && template.type === "string") return evaluated;
  return plainParmValue(template, parmFieldText("float", evaluated)) ?? template.default;
}

/**
 * The `parm/set` that puts `value` in parm `parm` of the node at `path`, or
 * null when it would change nothing or the parm cannot be set from the panel
 * (no such parm, one fixed at creation).
 */
export function parmSetCommands(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path,
  parm: string,
  value: ParmValue,
): readonly Command[] | null {
  const node = graph.nodes[path];
  if (node === undefined || valueTemplateOf(graph, types, path, parm) === null || isFixedParm(node.type, parm)) return null;
  if (sameParmValue(value, parmValueOf(graph, types, path, parm) ?? undefined)) return null;
  return [{ type: "parm/set", path, parm, value }];
}
