import {
  getNodeType,
  isValidName,
  nameOf,
  portsOf,
  type Command,
  type FlagName,
  type Graph,
  type NodeTypeRegistry,
  type ParmTemplate,
  type ParmValue,
  type Path,
} from "@lovely-nodes/core";

/**
 * One edit made in the Parameter panel. A parm edit carries what the field
 * holds: the text of a number or text field, the token of a menu, or the
 * checked state of a toggle. A reorder comes from the up/down controls of
 * the Inputs section's multi-input rows.
 */
export type PanelEdit =
  | { readonly kind: "parm"; readonly parm: string; readonly input: string | boolean }
  | { readonly kind: "rename"; readonly name: string }
  | { readonly kind: "flag"; readonly flag: FlagName }
  /** Moves the multi-input wire at flat input `input` one place up (earlier) or down (later). */
  | { readonly kind: "reorder"; readonly input: number; readonly direction: "up" | "down" };

/**
 * The transaction a panel edit on the node at `path` dispatches, or null when
 * the edit changes nothing or the field holds something that is not a value of
 * the parm's kind (the panel then shows the stored value again).
 */
export function panelEditCommands(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path,
  edit: PanelEdit,
): readonly Command[] | null {
  const node = graph.nodes[path];
  if (node === undefined) return null;

  switch (edit.kind) {
    case "rename": {
      const name = edit.name.trim();
      if (name === nameOf(path) || !isValidName(name)) return null;
      return [{ type: "node/rename", path, name }];
    }
    case "flag": {
      // Display moves by setting it elsewhere; clicking it on its holder does nothing.
      if (edit.flag === "display") {
        return node.flags.display === true ? null : [{ type: "flag/set", path, flag: "display", value: true }];
      }
      return [{ type: "flag/set", path, flag: edit.flag, value: node.flags[edit.flag] !== true }];
    }
    case "parm": {
      const template = getNodeType(types, node.type)?.parms.find((parm) => parm.name === edit.parm);
      if (template === undefined) return null;
      const value = parseParmInput(template, edit.input);
      if (value === null || value === node.parms[edit.parm]) return null;
      return [{ type: "parm/set", path, parm: edit.parm, value }];
    }
    case "reorder":
      return reorderCommands(graph, types, path, edit.input, edit.direction);
  }
}

/**
 * `wire/reorder` moving the multi-input wire at `input` one place, or null when
 * `input` is not one of its wires or there is no place to move to.
 */
function reorderCommands(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path,
  input: number,
  direction: "up" | "down",
): readonly Command[] | null {
  const node = graph.nodes[path];
  const ports = node === undefined ? undefined : portsOf(node, types);
  if (ports?.multiInput === undefined) return null;
  const first = ports.inputs.length;
  const to = direction === "up" ? input - 1 : input + 1;
  if (input < first || to < first || !hasWireInto(graph, path, input) || !hasWireInto(graph, path, to)) return null;
  return [{ type: "wire/reorder", node: path, from: input, to }];
}

function hasWireInto(graph: Graph, path: Path, input: number): boolean {
  return graph.wires.some((wire) => wire.to.node === path && wire.to.input === input);
}

/**
 * Turns what a field holds into a value of the parm's kind: an integer for
 * `int` (rounded), a finite number for `float`, a boolean for `toggle`, one of
 * the menu's tokens for `menu`, the text itself for `string`. Null when it
 * cannot be one.
 */
export function parseParmInput(template: ParmTemplate, input: string | boolean): ParmValue | null {
  if (template.type === "toggle") return typeof input === "boolean" ? input : null;
  if (typeof input !== "string") return null;
  switch (template.type) {
    case "string":
      return input;
    case "menu":
      return (template.menuItems ?? []).includes(input) ? input : null;
    case "int": {
      const number = parseNumber(input);
      return number === null ? null : Math.round(number);
    }
    case "float":
      return parseNumber(input);
    case "button":
      return null;
  }
}

function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}
