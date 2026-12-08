import { worstSeverity } from "./adapter-problem.js";
import { BOX_TITLE_HEIGHT, ITEM_BUTTON_SIZE, NOTE_LINE_HEIGHT } from "./boxes-notes.js";
import type { SceneBox, SceneNote } from "./boxes-notes-scene.js";
import type { PaletteColour } from "./draw-palette.js";
import { FLAG_SIDE_WIDTH, NODE_WIDTH, type Point, type Rect } from "./geometry.js";
import type { SceneNode, SceneWire } from "./scene.js";

/**
 * What the canvas drawer (`createSceneDrawer`) draws each scene item with,
 * decided here so it is tested headless: colours by palette name, widths and
 * dashes in network units, and where text goes. The drawer only applies them.
 */

/**
 * Fill and edge of a node's body (a box, or a dot's circle). `tint`, when set,
 * is the node's colour (ADR 0033), filled in place of `fill`; `lighten` lays a
 * light veil over it for the pointer's hover.
 */
export type BodyLook = {
  readonly fill: PaletteColour;
  readonly edge: PaletteColour;
  readonly edgeWidth: number;
  readonly tint: string | null;
  readonly lighten: boolean;
};

/**
 * The body of `node`; `visited` is a node the wire stroke has passed,
 * `hovered` one under the pointer. Later rules win, as they did in the
 * stylesheet: role, bypass and visit over hover for the fill; selection
 * over a problem for the edge: light grey for a selected node, the accent
 * (orange), thicker, for the current one. A node
 * whose problems are all warnings is edged in the warning colour. A node's
 * colour (ADR 0033) tints the fill in place of the role's, lightened under
 * the pointer; bypass and a visit still show in their own fill.
 */
export function bodyLook(node: SceneNode, visited: boolean, hovered: boolean): BodyLook {
  let fill: PaletteColour = hovered ? "nodeHover" : "node";
  let edge: PaletteColour = "nodeEdge";
  let edgeWidth = 1;
  if (node.role === "subnet") {
    fill = "subnet";
    edge = "subnetEdge";
    edgeWidth = 1.5;
  }
  if (node.role === "subnet-input") fill = "subnetInput";
  if (node.role === "subnet-output") fill = "subnetOutput";
  if (node.bypass) fill = "nodeBypassed";
  const problem = problemColour(node);
  if (problem !== null) {
    edge = problem;
    edgeWidth = 2;
  }
  if (node.selected) {
    edge = "selected";
    edgeWidth = 2;
  }
  if (node.current) {
    edge = "accent";
    edgeWidth = 3.5;
  }
  if (visited) {
    fill = "visited";
    edge = "accent";
    edgeWidth = 2;
  }
  const tint = node.bypass || visited ? null : node.colour;
  return { fill, edge, edgeWidth, tint, lighten: tint !== null && hovered };
}

/**
 * The colour of a node's problem edge and of its `!` mark: `problem` when any
 * of its problems is an error, `warning` when all are warnings, null for none.
 */
export function problemColour(node: SceneNode): PaletteColour | null {
  const severity = worstSeverity(node.problems);
  if (severity === null) return null;
  return severity === "error" ? "problem" : "warning";
}

/** How a wire is stroked; `dash` is empty for a solid line. */
export type WireLook = { readonly colour: PaletteColour; readonly width: number; readonly dash: readonly number[] };

export function wireLook(wire: SceneWire): WireLook {
  let colour: PaletteColour = "wire";
  let width = 2;
  let dash: readonly number[] = [];
  if (wire.selected) {
    colour = "accent";
    width = 3;
  }
  if (wire.problem) colour = "problem";
  if (wire.insert !== null) {
    colour = wire.insert === "accepted" ? "accent" : "problem";
    width = 5;
  }
  if (wire.cut) {
    colour = "problem";
    dash = CUT_DASH;
  }
  return { colour, width, dash };
}

/** The wire being dragged from an output. */
export const DRAFT_LOOK: WireLook = { colour: "wire", width: 2, dash: [5, 4] };
/** A wire the wire stroke would make on release. */
export const PLANNED_LOOK: WireLook = { colour: "accent", width: 2, dash: [6, 4] };
const CUT_DASH = [6, 4];

/** One key per distinct look, so wires or bodies sharing a look are drawn as one path. */
export function lookKey(look: BodyLook | WireLook): string {
  if ("fill" in look) return `${look.fill} ${look.edge} ${look.edgeWidth} ${look.tint ?? ""} ${look.lighten ? "lit" : ""}`;
  return `${look.colour} ${look.width} ${look.dash.join(",")}`;
}

/**
 * Below this scale text would be under about 4 screen pixels tall: names,
 * side notes, port numbers, problem marks and the text of boxes and notes are
 * left out, which also keeps a whole large network quick to draw.
 */
export const MIN_TEXT_SCALE = 0.3;

export function showsText(scale: number): boolean {
  return scale >= MIN_TEXT_SCALE;
}

/** The size of a node's name, in network units; its side note is smaller, in grey above it. */
export const NAME_FONT_SIZE = 15;
export const SIDE_NOTE_FONT_SIZE = 10;

/** Baseline of the name beside a node's box, centred on the box. */
export function nameAt(node: SceneNode): Point {
  return { x: node.box.x + NODE_WIDTH + 10, y: node.box.y + 20 };
}

/** Baseline of the side note (the type, or a boundary node's caption): above the name, level with the box's top. */
export function sideNoteAt(node: SceneNode): Point {
  return { x: node.box.x + NODE_WIDTH + 10, y: node.box.y + 2 };
}

/**
 * The area of a node's name that a double-click renames. Text is not measured
 * headless, so its width is estimated from the number of characters.
 */
export function nameRect(node: SceneNode): Rect {
  const at = nameAt(node);
  const width = Math.max(node.name.length, 2) * NAME_FONT_SIZE * 0.6 + 8;
  return { x: at.x - 4, y: node.box.y, width, height: node.box.height };
}

/** The side of a node type's icon (ADR 0032) inside the box, in network units. */
export const ICON_SIZE = 20;

/**
 * Where a node's icon is drawn: a square inside the box, left of centre, just
 * right of the left flag strips and centred on the box's height. Scaled with the
 * view like the box; drawn only while text is (`showsText`).
 */
export function iconRect(node: SceneNode): Rect {
  return {
    x: node.box.x + FLAG_SIDE_WIDTH + 8,
    y: node.box.y + (node.box.height - ICON_SIZE) / 2,
    width: ICON_SIZE,
    height: ICON_SIZE,
  };
}

/**
 * The problem mark (`!`) inside a box, left of the template flag: `at` is its
 * baseline, `rect` the area that shows the problems as a tooltip.
 */
export function problemMark(node: SceneNode): { readonly at: Point; readonly rect: Rect } {
  const x = node.box.x + NODE_WIDTH - FLAG_SIDE_WIDTH - 14;
  return { at: { x, y: node.box.y + 19 }, rect: { x: x - 2, y: node.box.y + 6, width: 10, height: 16 } };
}

/** A subnet input's number, centred just above its dot. */
export function portNumberAt(port: Point): Point {
  return { x: port.x, y: port.y - 8 };
}

/** A box's title: its member count when collapsed, `box` standing in for an empty title. */
export function boxLabel(box: SceneBox): { readonly text: string; readonly at: Point } {
  const text = box.collapsed ? `${box.title === "" ? "box" : box.title} (${box.memberCount})` : box.title;
  return { text, at: { x: box.titleBar.x + ITEM_BUTTON_SIZE + 10, y: box.titleBar.y + BOX_TITLE_HEIGHT - 7 } };
}

/** A note's lines, each at its baseline, and the rectangle they are clipped to (between the buttons). */
export function noteText(note: SceneNote): { readonly clip: Rect; readonly lines: readonly { text: string; at: Point }[] } {
  const left = note.rect.x + ITEM_BUTTON_SIZE + 8;
  const clip = { x: left, y: note.rect.y, width: Math.max(0, note.rect.width - 2 * (ITEM_BUTTON_SIZE + 8)), height: note.rect.height };
  const lines = note.lines.map((text, index) => ({ text, at: { x: left, y: note.rect.y + 4 + NOTE_LINE_HEIGHT * (index + 1) - 5 } }));
  return { clip, lines };
}

/** The collapse toggle's triangle in `at`: pointing down while expanded, right while collapsed. */
export function collapseMark(at: Rect, collapsed: boolean): readonly Point[] {
  const { x, y, width: w, height: h } = at;
  if (collapsed) {
    return [
      { x: x + w * 0.3, y: y + h * 0.2 },
      { x: x + w * 0.8, y: y + h * 0.5 },
      { x: x + w * 0.3, y: y + h * 0.8 },
    ];
  }
  return [
    { x: x + w * 0.2, y: y + h * 0.3 },
    { x: x + w * 0.8, y: y + h * 0.3 },
    { x: x + w * 0.5, y: y + h * 0.8 },
  ];
}

/** The resize handle's triangle filling the bottom-right half of `at`. */
export function resizeMark(at: Rect): readonly Point[] {
  return [
    { x: at.x + at.width, y: at.y },
    { x: at.x + at.width, y: at.y + at.height },
    { x: at.x, y: at.y + at.height },
  ];
}
