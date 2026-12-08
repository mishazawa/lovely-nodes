import { declaredParms, getNodeType, isExpression, type Command, type Graph, type NodeTypeRegistry, type ParmValue, type Path } from "@lovely-nodes/core";
import { sameParmValue } from "./parm-edit.js";

/**
 * The `#rrggbb` a colour parm's swatch shows (ADR 0036) for its components'
 * values in order (red, green, blue; alpha is not drawn). Each is clamped to
 * 0–1; one holding an expression or no number counts as 0.
 */
export function swatchHex(values: readonly ParmValue[]): string {
  let hex = "#";
  for (let component = 0; component < 3; component++) {
    const value = values[component];
    const number = typeof value === "number" && !isExpression(value) && Number.isFinite(value) ? value : 0;
    const byte = Math.round(Math.min(1, Math.max(0, number)) * 255);
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/** The red, green and blue of `#rrggbb` as floats from 0 to 1, rounded to 4 places; null for other text. */
export function hexComponents(hex: string): readonly [number, number, number] | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (match === null) return null;
  const channel = (text: string | undefined): number => Math.round((parseInt(text ?? "0", 16) / 255) * 10000) / 10000;
  return [channel(match[1]), channel(match[2]), channel(match[3])];
}

/**
 * The transaction a pick of `hex` in the swatch of the colour parm `color` of the
 * node at `path` dispatches: one `parm/set` per red, green and blue component
 * whose value changes (an expression is replaced), alpha left alone; null when
 * nothing changes, `hex` is no colour or the node has no such colour.
 */
export function colourPickCommands(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path,
  color: string,
  hex: string,
): readonly Command[] | null {
  const node = graph.nodes[path];
  const nodeType = node === undefined ? undefined : getNodeType(types, node.type);
  const picked = hexComponents(hex);
  if (node === undefined || nodeType === undefined || picked === null) return null;
  const commands: Command[] = [];
  for (const declared of declaredParms(nodeType, node.parms)) {
    const tuple = declared.tuple;
    if (tuple === null || !tuple.color || tuple.name !== color) continue;
    const value = picked[tuple.component];
    if (value === undefined || sameParmValue(value, node.parms[declared.template.name])) continue;
    commands.push({ type: "parm/set", path, parm: declared.template.name, value });
  }
  return commands.length === 0 ? null : commands;
}
