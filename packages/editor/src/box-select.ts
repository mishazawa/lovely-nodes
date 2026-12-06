import type { Path } from "@lovely-nodes/core";
import type { Point, Rect } from "./geometry.js";
import type { SelectMode } from "./gesture.js";
import type { Scene, Selection } from "./scene.js";
import { addNodes, removeNodes, selectNodes } from "./selection.js";

/** The rectangle spanned by two corners, in either order. */
export function boxRect(a: Point, b: Point): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

/** Every drawn node whose box `rect` touches, in drawing order. Wires are never taken. */
export function nodesTouching(scene: Scene, rect: Rect): Path[] {
  const touched: Path[] = [];
  for (const node of scene.nodes) {
    if (overlaps(node.box, rect)) touched.push(node.path);
  }
  return touched;
}

/**
 * The selection a box gives: `touched` replaces `base`, is added to it (Shift)
 * or taken out of it (Cmd). On replace the current node stays when the box
 * took it again, else it is the last node taken; a box over nothing clears.
 */
export function boxSelection(base: Selection, touched: readonly Path[], mode: SelectMode): Selection {
  switch (mode) {
    case "replace":
      return selectNodes(touched, base.current);
    case "add":
      return addNodes(base, touched);
    case "remove":
      return removeNodes(base, touched);
  }
}

/** True when the rectangles share at least a point (edges touching count). */
function overlaps(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}
