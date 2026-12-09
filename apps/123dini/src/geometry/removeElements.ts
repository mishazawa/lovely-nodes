// Removing points, primitives and vertices: a new geometry with the remaining
// elements renumbered in their old order, every column and group compacted and
// the topology rebuilt. Which elements go is the caller's policy; this keeps the
// geometry sound: a removed primitive takes its vertices with it, and so does a
// removed point (a vertex cannot refer to nothing). A primitive left with no
// vertices or too few stays; removing it is the caller's choice.
import type { ElementTable, Geometry } from "./geometry.js";
import { remapEdgeGroups } from "./edges.js";
import { gatherTable } from "./gatherRows.js";

/** Which elements to remove: one byte per row, non-zero to remove. A missing mask removes none of that class. */
export type RemovalMasks = {
  readonly points?: Uint8Array;
  readonly primitives?: Uint8Array;
  readonly vertices?: Uint8Array;
};

/**
 * A new geometry without the masked elements, nor the vertices of removed
 * primitives and removed points. With nothing to remove the input itself comes
 * back; a table that loses nothing is shared. Throws when a mask's length does
 * not match its table: that is a programming error.
 */
export function removeElements(geometry: Geometry, masks: RemovalMasks): Geometry {
  const { points, primitives, vertices } = geometry;
  checkLength("points", masks.points, points.count);
  checkLength("primitives", masks.primitives, primitives.count);
  checkLength("vertices", masks.vertices, vertices.count);

  // Vertices go with their primitive and their point.
  const removeVertex = new Uint8Array(vertices.count);
  for (let prim = 0; prim < primitives.count; prim++) {
    const primGone = masks.primitives !== undefined && masks.primitives[prim] !== 0;
    for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) {
      const pointGone = masks.points !== undefined && masks.points[geometry.vertexPoint[v] as number] !== 0;
      const own = masks.vertices !== undefined && masks.vertices[v] !== 0;
      if (primGone || pointGone || own) removeVertex[v] = 1;
    }
  }

  const pointSources = keptRows(masks.points, points.count);
  const primSources = keptRows(masks.primitives, primitives.count);
  const vertexSources = keptRows(removeVertex, vertices.count);
  if (pointSources.length === points.count && primSources.length === primitives.count && vertexSources.length === vertices.count) {
    return geometry;
  }

  // Old point number → new; removed points are never looked up (their vertices are gone).
  const newPoint = new Int32Array(points.count).fill(-1);
  for (let i = 0; i < pointSources.length; i++) newPoint[pointSources[i] as number] = i;
  const vertexPoint = new Int32Array(vertexSources.length);
  for (let i = 0; i < vertexSources.length; i++) vertexPoint[i] = newPoint[geometry.vertexPoint[vertexSources[i] as number] as number] as number;

  const primStart = new Int32Array(primSources.length + 1);
  const primClosed = new Uint8Array(primSources.length);
  for (let i = 0; i < primSources.length; i++) {
    const prim = primSources[i] as number;
    primClosed[i] = geometry.primClosed[prim] as number;
    let kept = 0;
    for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) {
      if (removeVertex[v] === 0) kept++;
    }
    primStart[i + 1] = (primStart[i] as number) + kept;
  }

  return {
    ...geometry,
    points: compacted(points, pointSources),
    vertices: compacted(vertices, vertexSources),
    primitives: compacted(primitives, primSources),
    vertexPoint,
    primStart,
    primClosed: primSources.length === primitives.count ? geometry.primClosed : primClosed,
    edgeGroups: pointSources.length === points.count ? geometry.edgeGroups : remapEdgeGroups(geometry.edgeGroups, newPoint),
  };
}

function checkLength(what: string, mask: Uint8Array | undefined, count: number): void {
  if (mask !== undefined && mask.length !== count) throw new Error(`removeElements: the ${what} mask has ${mask.length} entries for ${count} rows`);
}

/** The rows a mask keeps, in order. */
function keptRows(mask: Uint8Array | undefined, count: number): Int32Array {
  let kept = 0;
  for (let row = 0; row < count; row++) if (mask === undefined || mask[row] === 0) kept++;
  const sources = new Int32Array(kept);
  let at = 0;
  for (let row = 0; row < count; row++) if (mask === undefined || mask[row] === 0) sources[at++] = row;
  return sources;
}

function compacted(table: ElementTable, sources: Int32Array): ElementTable {
  return sources.length === table.count ? table : gatherTable(table, sources);
}
