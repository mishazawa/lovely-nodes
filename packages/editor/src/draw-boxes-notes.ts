import { BOX_TITLE_HEIGHT, ITEM_BUTTON_SIZE, NOTE_LINE_HEIGHT } from "./boxes-notes.js";
import type { SceneBox, SceneNote } from "./boxes-notes-scene.js";
import type { Rect } from "./geometry.js";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Draws network boxes then sticky notes, in network space; the caller places the group under the wires. */
export function drawBoxesAndNotes(svg: SVGSVGElement, boxes: readonly SceneBox[], notes: readonly SceneNote[]): SVGElement {
  const group = element(svg, "g", { class: "ln-items" });
  for (const box of boxes) group.append(drawBox(svg, box));
  for (const note of notes) group.append(drawNote(svg, note));
  return group;
}

function drawBox(svg: SVGSVGElement, box: SceneBox): SVGElement {
  const classes = ["ln-netbox"];
  if (box.collapsed) classes.push("ln-collapsed");
  if (box.selected) classes.push("ln-selected");
  const group = element(svg, "g", { class: classes.join(" "), "data-box": box.id });
  if (!box.collapsed) group.append(rect(svg, "ln-netbox-frame", box.rect, { fill: box.colour, rx: "6" }));
  group.append(rect(svg, "ln-netbox-title", box.titleBar, { fill: box.colour, rx: "6" }));
  group.append(collapseToggle(svg, box.collapseButton, box.collapsed));
  const label = box.collapsed ? `${box.title === "" ? "box" : box.title} (${box.memberCount})` : box.title;
  group.append(text(svg, "ln-netbox-label", box.titleBar.x + ITEM_BUTTON_SIZE + 10, box.titleBar.y + BOX_TITLE_HEIGHT - 7, label));
  group.append(rect(svg, "ln-swatch", box.colourSwatch, { fill: box.colour, rx: "3" }));
  if (box.resizeHandle !== null) group.append(resizeHandle(svg, box.resizeHandle));
  return group;
}

function drawNote(svg: SVGSVGElement, note: SceneNote): SVGElement {
  const classes = ["ln-note"];
  if (note.collapsed) classes.push("ln-collapsed");
  if (note.selected) classes.push("ln-selected");
  const group = element(svg, "g", { class: classes.join(" "), "data-note": note.id });
  group.append(rect(svg, "ln-note-body", note.rect, { fill: note.colour, rx: "3" }));
  // A nested svg clips the text to the note.
  const textLeft = ITEM_BUTTON_SIZE + 8;
  const clip = element(svg, "svg", {
    x: String(note.rect.x + textLeft),
    y: String(note.rect.y),
    width: String(Math.max(0, note.rect.width - 2 * textLeft)),
    height: String(note.rect.height),
    class: "ln-note-text",
  });
  note.lines.forEach((line, index) => {
    clip.append(text(svg, "ln-note-line", 0, 4 + NOTE_LINE_HEIGHT * (index + 1) - 5, line));
  });
  group.append(clip);
  group.append(collapseToggle(svg, note.collapseButton, note.collapsed));
  group.append(rect(svg, "ln-swatch", note.colourSwatch, { fill: note.colour, rx: "3" }));
  if (note.resizeHandle !== null) group.append(resizeHandle(svg, note.resizeHandle));
  return group;
}

/** A triangle pointing down while expanded, right while collapsed. */
function collapseToggle(svg: SVGSVGElement, at: Rect, collapsed: boolean): SVGElement {
  const group = element(svg, "g", { class: "ln-collapse" });
  group.append(rect(svg, "ln-collapse-hit", at, {}));
  const { x, y, width: w, height: h } = at;
  const points = collapsed
    ? `${x + w * 0.3},${y + h * 0.2} ${x + w * 0.8},${y + h * 0.5} ${x + w * 0.3},${y + h * 0.8}`
    : `${x + w * 0.2},${y + h * 0.3} ${x + w * 0.8},${y + h * 0.3} ${x + w * 0.5},${y + h * 0.8}`;
  group.append(element(svg, "polygon", { class: "ln-collapse-mark", points }));
  return group;
}

function resizeHandle(svg: SVGSVGElement, at: Rect): SVGElement {
  const { x, y, width, height } = at;
  return element(svg, "path", { class: "ln-resize", d: `M${x + width},${y} L${x + width},${y + height} L${x},${y + height} Z` });
}

function rect(svg: SVGSVGElement, className: string, at: Rect, extra: Record<string, string>): SVGElement {
  return element(svg, "rect", {
    class: className,
    x: String(at.x),
    y: String(at.y),
    width: String(at.width),
    height: String(at.height),
    ...extra,
  });
}

function text(svg: SVGSVGElement, className: string, x: number, y: number, content: string): SVGElement {
  const node = element(svg, "text", { class: className, x: String(x), y: String(y) });
  node.textContent = content;
  return node;
}

function element(svg: SVGSVGElement, name: string, attributes: Record<string, string>): SVGElement {
  const created = svg.ownerDocument.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) created.setAttribute(key, value);
  return created;
}
