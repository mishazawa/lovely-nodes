import {
  clampToHardRange,
  declaredParm,
  getNodeType,
  isExpression,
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
      const nodeType = getNodeType(types, node.type);
      const template = nodeType === undefined ? undefined : declaredParm(nodeType, node.parms, edit.parm)?.template;
      if (template === undefined) return null;
      const value = parseParmInput(template, edit.input);
      if (value === null || sameParmValue(value, node.parms[edit.parm])) return null;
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
 * Turns what a field holds into what the parm should hold (ADR 0023, #251):
 * - `int` / `float` / `menu` / `toggle`: text that is a value of the kind is
 *   that value (`plainParmValue`); any other text is an expression `{ expr }`
 *   of the trimmed text, so `(ch ../box1/sizey) * 2` typed into a float field
 *   is stored as an expression. A toggle's box gives its checked state.
 * - `string` and `node` (a node path, ADR 0030): the text itself, except text wholly wrapped in backticks,
 *   `` `(ch ../box1/name)` ``, which is the expression between them. A leading
 *   backslash escapes that: `` \`text` `` is the literal `` `text` `` (one
 *   backslash is removed, so `parmFieldText` can show any literal).
 * Null when it is nothing to store: empty text in a field that is not a
 * string, a checked state for a parm that is not a toggle, a button.
 */
export function parseParmInput(template: ParmTemplate, input: string | boolean): ParmValue | null {
  if (typeof input === "boolean") return template.type === "toggle" ? input : null;
  if (template.type === "button") return null;
  if (template.type === "string" || template.type === "node") return parseStringInput(input);
  const plain = plainParmValue(template, input);
  if (plain !== null) return plain;
  const text = input.trim();
  return text === "" ? null : { expr: text };
}

/**
 * The plain value of the parm's kind that `text` means, or null when it is
 * none: an integer for `int` (rounded), a finite number for `float` (both
 * clamped to the locked ends of the parm's range, ADR 0035), one of the
 * menu's tokens for `menu`, `1` / `true` / `on` or `0` / `false` / `off` for a
 * `toggle`, the text itself for `string` and `node`.
 */
export function plainParmValue(template: ParmTemplate, text: string): ParmValue | null {
  switch (template.type) {
    case "string":
    case "node":
      return text;
    case "menu": {
      const token = text.trim();
      return (template.menuItems ?? []).includes(token) ? token : null;
    }
    case "int": {
      const number = parseNumber(text);
      return number === null ? null : clampToHardRange(template, Math.round(number));
    }
    case "float":
    case "color": {
      const number = parseNumber(text);
      return number === null ? null : clampToHardRange(template, number);
    }
    case "toggle": {
      const word = text.trim().toLowerCase();
      if (word === "1" || word === "true" || word === "on") return true;
      if (word === "0" || word === "false" || word === "off") return false;
      return null;
    }
    case "button":
    case "multi":
    case "folder":
    case "ramp":
      return null;
  }
}

/**
 * The text a parm field shows for `value`, which `parseParmInput` turns back
 * into the same value: an expression's text (wrapped in backticks in a string
 * field), a number as written, a toggle as `1` or `0`, and a string as it is,
 * with a backslash added before one that would read as a backticked expression.
 */
export function parmFieldText(kind: ParmTemplate["type"], value: ParmValue): string {
  const textual = kind === "string" || kind === "node";
  if (isExpression(value)) return textual ? `\`${value.expr}\`` : value.expr;
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "string" && textual && BACKTICKED.test(value)) return `\\${value}`;
  return String(value);
}

/** Whether two parm values are the same: equal plain values, or expressions with the same text. */
export function sameParmValue(a: ParmValue, b: ParmValue | undefined): boolean {
  if (b === undefined) return false;
  if (isExpression(a) || isExpression(b)) return isExpression(a) && isExpression(b) && a.expr === b.expr;
  return a === b;
}

/** Backslashes, then text wholly wrapped in backticks (two at least). */
const BACKTICKED = /^(\\*)(`[\s\S]*`)$/;

function parseStringInput(input: string): ParmValue {
  const match = BACKTICKED.exec(input);
  if (match === null) return input;
  const [, backslashes = "", wrapped = ""] = match;
  return backslashes === "" ? { expr: wrapped.slice(1, -1) } : input.slice(1);
}

function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}
