// What a pick in the viewport selects, and how a selection carries over. Pure: the
// pointer handling in viewportInput.ts and mountViewport.ts only forwards positions.
import { geometryEdges, type Geometry } from "../geometry/index.js";
import type { Camera } from "./camera.js";
import {
  applyPick,
  cameraRay,
  edgesInRect,
  pickEdge,
  pickPoint,
  pickPrimitive,
  pointsInRect,
  primitivesInRect,
  projectPoints,
  screenView,
  type PickMode,
} from "./picking.js";
import { isClick } from "./pointerGesture.js";
import type { ComponentSelection } from "./viewportTypes.js";

/** How near a point must be to the pointer to be picked, in pixels. */
const POINT_RADIUS = 8;

/** Where a pick started and ended, in canvas CSS pixels, and the canvas size. */
export type PickDrag = {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly width: number;
  readonly height: number;
};

/** The selection after a pick: a click picks what is under it, a drag what is in the box; `mode` says how it joins the picks so far. */
export function pickedSelection(geometry: Geometry, camera: Camera, selection: ComponentSelection, drag: PickDrag, mode: PickMode): ComponentSelection {
  const { x0, y0, x1, y1, width, height } = drag;
  const projected = projectPoints(geometry, screenView(camera, width, height), width, height);
  let picked: number[];
  if (isClick(x0, y0, x1, y1)) {
    const hit =
      selection.type === "point"
        ? pickPoint(projected, x1, y1, POINT_RADIUS)
        : selection.type === "edge"
          ? pickEdge(geometry, projected, x1, y1, POINT_RADIUS)
          : pickPrimitive(geometry, cameraRay(camera, width, height, x1, y1), { projected, x: x1, y: y1, radius: POINT_RADIUS });
    picked = hit < 0 ? [] : [hit];
  } else {
    const rect = { x0, y0, x1, y1 };
    picked =
      selection.type === "point"
        ? pointsInRect(projected, rect)
        : selection.type === "edge"
          ? edgesInRect(geometry, projected, rect)
          : primitivesInRect(geometry, projected, rect);
  }
  return { type: selection.type, elements: applyPick(selection.elements, picked, mode) };
}

/** An edge selection with its point pairs, for the app to name; others as they are. */
export function withPairs(geometry: Geometry | undefined, chosen: ComponentSelection): ComponentSelection {
  if (chosen.type !== "edge" || geometry === undefined) return chosen;
  const edges = geometryEdges(geometry);
  const pairs: number[] = [];
  for (const e of chosen.elements) if (e * 2 < edges.length) pairs.push(edges[e * 2] as number, edges[e * 2 + 1] as number);
  return { ...chosen, pairs };
}

/** The selection kept when the shown geometry changes: the same numbers mean the same elements only while the counts hold. */
export function keptSelection(before: Geometry | undefined, next: Geometry | undefined, selection: ComponentSelection): ComponentSelection {
  const kept =
    before !== undefined &&
    next !== undefined &&
    before.points.count === next.points.count &&
    before.primitives.count === next.primitives.count &&
    (selection.type !== "edge" || geometryEdges(before).length === geometryEdges(next).length);
  return kept ? selection : { type: selection.type, elements: [] };
}
