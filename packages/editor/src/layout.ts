import type { Path, StoreEvent } from "@lovely-nodes/core";
import { NODE_HEIGHT, NODE_WIDTH, type Point, type Rect } from "./geometry.js";

/**
 * Editor-owned node positions (top-left corner of the box, in network units),
 * keyed by path and kept outside the graph (ADR 0003).
 */
export type Layout = Readonly<Record<Path, Point>>;

/**
 * Keeps a layout in step with core's events: a rename re-keys the node and its
 * descendants; a delete keeps the entry, so undoing the delete restores the
 * position.
 */
export function followLayoutEvents(layout: Layout, events: readonly StoreEvent[]): Layout {
  let next = layout;
  for (const event of events) {
    if (event.type === "node:renamed") next = applyRenames(next, event.renames);
  }
  return next;
}

function applyRenames(layout: Layout, renames: readonly { readonly from: Path; readonly to: Path }[]): Layout {
  const moved: Record<Path, Point> = {};
  const result: Record<Path, Point> = { ...layout };
  // Take every old entry out first, then put them back under their new paths,
  // so a rename chain inside one event can never overwrite a moved entry.
  for (const { from, to } of renames) {
    const position = layout[from];
    if (position === undefined) continue;
    moved[to] = position;
    delete result[from];
  }
  return { ...result, ...moved };
}

export function setPosition(layout: Layout, path: Path, position: Point): Layout {
  return { ...layout, [path]: position };
}

/**
 * The box around the nodes at `paths` that have a position (each node a
 * NODE_WIDTH × NODE_HEIGHT box), or null when none has one.
 */
export function layoutBounds(layout: Layout, paths: readonly Path[]): Rect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const path of paths) {
    const position = layout[path];
    if (position === undefined) continue;
    left = Math.min(left, position.x);
    top = Math.min(top, position.y);
    right = Math.max(right, position.x + NODE_WIDTH);
    bottom = Math.max(bottom, position.y + NODE_HEIGHT);
  }
  if (left === Infinity) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The top-left corner that centres a node box on `centre`. */
export function nodeBoxAt(centre: Point): Point {
  return { x: centre.x - NODE_WIDTH / 2, y: centre.y - NODE_HEIGHT / 2 };
}

export function rectCentre(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** Gap between the boxes of a `nodeRow`: room for the caption beside each box (`input 1 ← file1`). */
export const ROW_GAP = 120;

/** Top-left corners of `count` node boxes in a row (ROW_GAP apart) with its top at `top`, centred on `centreX`. */
export function nodeRow(count: number, centreX: number, top: number): Point[] {
  const width = count * NODE_WIDTH + Math.max(0, count - 1) * ROW_GAP;
  const left = centreX - width / 2;
  const points: Point[] = [];
  for (let index = 0; index < count; index++) points.push({ x: left + index * (NODE_WIDTH + ROW_GAP), y: top });
  return points;
}
