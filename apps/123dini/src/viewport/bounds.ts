// Axis-aligned bounding boxes of a geometry's points, or of a selection's: what the camera frames.
import { geometryEdges, positions, type Geometry } from "../geometry/index.js";

export type Bounds = {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
};

/** The bounds of every point, or undefined for a geometry with no points (or only non-finite ones). */
export function geometryBounds(geometry: Geometry): Bounds | undefined {
  const all = new Array<number>(geometry.points.count);
  for (let i = 0; i < all.length; i++) all[i] = i;
  return pointsBounds(geometry, all);
}

/** Picked elements: point, edge (an index into `geometryEdges`) or primitive numbers. */
export type ElementSelection = { readonly type: "point" | "edge" | "primitive"; readonly elements: readonly number[] };

/** The bounds of the points the selection touches: its points, its edges' ends, its primitives' corners. Undefined when it touches none. */
export function selectionBounds(geometry: Geometry, selection: ElementSelection): Bounds | undefined {
  const points: number[] = [];
  if (selection.type === "point") {
    for (const p of selection.elements) if (p >= 0 && p < geometry.points.count) points.push(p);
  } else if (selection.type === "edge") {
    const edges = geometryEdges(geometry);
    for (const e of selection.elements) if (e >= 0 && e * 2 + 1 < edges.length) points.push(edges[e * 2] as number, edges[e * 2 + 1] as number);
  } else {
    for (const prim of selection.elements) {
      if (prim < 0 || prim >= geometry.primitives.count) continue;
      for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) points.push(geometry.vertexPoint[v] as number);
    }
  }
  return pointsBounds(geometry, points);
}

/** The bounds of the listed points, skipping non-finite positions; undefined when none is left. */
function pointsBounds(geometry: Geometry, points: readonly number[]): Bounds | undefined {
  const p = positions(geometry).values;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (const i of points) {
    const x = p[i * 3] as number;
    const y = p[i * 3 + 1] as number;
    const z = p[i * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    any = true;
    if (x < (min[0] as number)) min[0] = x;
    if (y < (min[1] as number)) min[1] = y;
    if (z < (min[2] as number)) min[2] = z;
    if (x > (max[0] as number)) max[0] = x;
    if (y > (max[1] as number)) max[1] = y;
    if (z > (max[2] as number)) max[2] = z;
  }
  if (!any) return undefined;
  return { min: [min[0] as number, min[1] as number, min[2] as number], max: [max[0] as number, max[1] as number, max[2] as number] };
}
