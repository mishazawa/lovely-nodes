import {
  isExpression,
  isFixedParm,
  type Graph,
  type NodeTypeRegistry,
  type Path,
  type ReferenceTarget,
} from "@lovely-nodes/core";
import { sameParmValue } from "./parm-edit.js";
import { parmValueOf, pastedParmValue, valueTemplateOf } from "./parm-paste.js";

/** What a row of a parm's context menu does (#251). */
export type ParmMenuAction =
  | "copy"
  | "paste-relative"
  | "paste-absolute"
  | "paste-value"
  | "edit-expression"
  | "delete-expression"
  | "revert";

/** One row of a parm's context menu. */
export type ParmContextRow = {
  readonly action: ParmMenuAction;
  readonly label: string;
  /** Greyed and not pickable when false. */
  readonly enabled: boolean;
};

/**
 * The rows of the context menu of parm `parm` of the node at `path` (a right
 * click on its row in the Parameter panel, as in Houdini), with `copied` the
 * parm Copy Parameter remembered: Copy Parameter; Paste Relative Reference,
 * Paste Absolute Reference and Paste Value, each enabled when it would set
 * something; Edit Expression on a toggle or menu that holds a plain value (its
 * box or list has no text to type into; Alt+E on the field does the same);
 * Delete Expression while the parm holds one; Revert to Default unless it
 * holds the default. A parm fixed at creation can only be copied. Empty for a
 * parm that holds no value (a button) or a missing node.
 */
export function parmContextMenu(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path,
  parm: string,
  copied: ReferenceTarget | null,
): ParmContextRow[] {
  const node = graph.nodes[path];
  const template = valueTemplateOf(graph, types, path, parm);
  const value = parmValueOf(graph, types, path, parm);
  if (node === undefined || template === null || value === null) return [];
  const editable = !isFixedParm(node.type, parm);
  const pastes = (kind: "relative-reference" | "absolute-reference" | "value"): boolean => {
    if (copied === null) return false;
    const pasted = pastedParmValue(graph, types, copied, path, parm, kind);
    return pasted !== null && !sameParmValue(pasted, value);
  };
  const rows: ParmContextRow[] = [
    { action: "copy", label: "Copy Parameter", enabled: true },
    { action: "paste-relative", label: "Paste Relative Reference", enabled: pastes("relative-reference") },
    { action: "paste-absolute", label: "Paste Absolute Reference", enabled: pastes("absolute-reference") },
    { action: "paste-value", label: "Paste Value", enabled: pastes("value") },
  ];
  const expression = isExpression(value);
  if ((template.type === "toggle" || template.type === "menu") && !expression) {
    rows.push({ action: "edit-expression", label: "Edit Expression", enabled: editable });
  }
  if (expression) rows.push({ action: "delete-expression", label: "Delete Expression", enabled: editable });
  rows.push({ action: "revert", label: "Revert to Default", enabled: editable && !sameParmValue(template.default, value) });
  return rows;
}
