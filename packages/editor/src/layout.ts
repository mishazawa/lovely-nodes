import type { Path, StoreEvent } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";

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
