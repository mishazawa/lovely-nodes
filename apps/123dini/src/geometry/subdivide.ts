// Catmull-Clark subdivision of closed polygons. Each level turns a face of n corners
// into n quads around a new face point, through new edge points, with the old points
// moved by the Catmull-Clark rules. Every new or moved point is a weighted mix of old
// points, so point attributes are smoothed exactly like P (`mixTable`). Vertex
// attributes are interpolated linearly across each face: a corner keeps its value, an
// edge vertex takes the mean of its edge's two, the centre the mean of the face's.
// Polylines, faces not chosen and points they use stay as they are.
import { gatherTable } from "./gatherRows.js";
import type { Geometry } from "./geometry.js";
import { mixTable, rowMixBuilder } from "./mixRows.js";

/** How the border of an open surface is treated: corners (points of one face) kept, or only the edges' rule. */
export type SubdivideBoundary = "edgesAndCorners" | "edgesOnly";

export type SubdivideOptions = {
  /** Levels of subdivision; 0 gives the input back. */
  readonly depth: number;
  readonly boundary: SubdivideBoundary;
  /** One byte per primitive, non-zero for the faces subdivided; absent: all. */
  readonly primitives?: Uint8Array;
};

export function subdivide(geometry: Geometry, options: SubdivideOptions): Geometry {
  let result = geometry;
  let chosen = options.primitives;
  for (let level = 0; level < Math.floor(options.depth); level++) {
    const next = subdivideOnce(result, options.boundary, chosen);
    result = next.geometry;
    chosen = next.chosen;
  }
  return result;
}

type Weights = Map<number, number>;

function addWeight(into: Weights, point: number, weight: number): void {
  into.set(point, (into.get(point) ?? 0) + weight);
}

function addScaled(into: Weights, from: ReadonlyMap<number, number>, scale: number): void {
  for (const [point, weight] of from) addWeight(into, point, weight * scale);
}

/** One level; also which output primitives came from subdivided faces, for the next level. */
function subdivideOnce(geometry: Geometry, boundary: SubdivideBoundary, chosen: Uint8Array | undefined): { geometry: Geometry; chosen: Uint8Array | undefined } {
  const { vertexPoint, primStart, primClosed } = geometry;
  const prims = geometry.primitives.count;
  const pointCount = geometry.points.count;
  const isFace = new Uint8Array(prims);
  let anyFace = false;
  for (let prim = 0; prim < prims; prim++) {
    const corners = (primStart[prim + 1] as number) - (primStart[prim] as number);
    if (primClosed[prim] === 1 && corners >= 3 && (chosen === undefined || chosen[prim] !== 0)) {
      isFace[prim] = 1;
      anyFace = true;
    }
  }
  if (!anyFace) return { geometry, chosen };

  // Points used by anything that is not subdivided stay where they are.
  const pinned = new Uint8Array(pointCount);
  for (let prim = 0; prim < prims; prim++) {
    if (isFace[prim] === 1) continue;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) pinned[vertexPoint[v] as number] = 1;
  }

  // Edges of the faces: their key, how many faces use them, and the faces.
  const edgeKey = (a: number, b: number) => Math.min(a, b) * pointCount + Math.max(a, b);
  const edgeFaces = new Map<number, number[]>();
  const pointFaces: number[][] = Array.from({ length: pointCount }, () => []);
  const pointNeighbours: Set<number>[] = Array.from({ length: pointCount }, () => new Set<number>());
  for (let prim = 0; prim < prims; prim++) {
    if (isFace[prim] === 0) continue;
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    for (let v = start; v < end; v++) {
      const a = vertexPoint[v] as number;
      const b = vertexPoint[v + 1 < end ? v + 1 : start] as number;
      pointFaces[a]!.push(prim);
      if (a === b) continue;
      pointNeighbours[a]!.add(b);
      pointNeighbours[b]!.add(a);
      const key = edgeKey(a, b);
      const faces = edgeFaces.get(key);
      if (faces === undefined) edgeFaces.set(key, [prim]);
      else faces.push(prim);
    }
  }
  const isBorder = (a: number, b: number) => (edgeFaces.get(edgeKey(a, b))?.length ?? 0) !== 2;

  // Face points: the mean of the face's points.
  const facePoint = new Map<number, Weights>();
  for (let prim = 0; prim < prims; prim++) {
    if (isFace[prim] === 0) continue;
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const weights: Weights = new Map();
    for (let v = start; v < end; v++) addWeight(weights, vertexPoint[v] as number, 1 / (end - start));
    facePoint.set(prim, weights);
  }

  const mix = rowMixBuilder();
  // Old points, moved (or kept).
  for (let point = 0; point < pointCount; point++) mix.add(movedPoint(point));
  const faceRow = new Map<number, number>();
  for (const [prim, weights] of facePoint) faceRow.set(prim, mix.add(weights));
  const edgeRow = new Map<number, number>();
  for (const [key, faces] of edgeFaces) {
    const a = Math.floor(key / pointCount);
    const b = key - a * pointCount;
    const weights: Weights = new Map();
    if (faces.length === 2) {
      addWeight(weights, a, 0.25);
      addWeight(weights, b, 0.25);
      for (const face of faces) addScaled(weights, facePoint.get(face) as Weights, 0.25);
    } else {
      addWeight(weights, a, 0.5);
      addWeight(weights, b, 0.5);
    }
    edgeRow.set(key, mix.add(weights));
  }

  function movedPoint(point: number): Weights {
    const neighbours = pointNeighbours[point] as Set<number>;
    const faces = pointFaces[point] as number[];
    if (pinned[point] === 1 || faces.length === 0) return new Map([[point, 1]]);
    const border: number[] = [];
    for (const other of neighbours) if (isBorder(point, other)) border.push(other);
    const weights: Weights = new Map();
    if (border.length === 0) {
      // Interior: (F + 2R + (n - 3)P) / n.
      const n = neighbours.size;
      for (const face of faces) addScaled(weights, facePoint.get(face) as Weights, 1 / (faces.length * n));
      for (const other of neighbours) {
        addWeight(weights, point, 1 / (n * n));
        addWeight(weights, other, 1 / (n * n));
      }
      addWeight(weights, point, (n - 3) / n);
      return weights;
    }
    const corner = faces.length === 1 && boundary === "edgesAndCorners";
    if (border.length !== 2 || corner) return new Map([[point, 1]]);
    addWeight(weights, point, 0.75);
    addWeight(weights, border[0] as number, 0.125);
    addWeight(weights, border[1] as number, 0.125);
    return weights;
  }

  // New topology: per face its quads in place; the rest as it was.
  const vertexMix = rowMixBuilder();
  const newVertexPoint: number[] = [];
  const starts: number[] = [0];
  const closed: number[] = [];
  const primSources: number[] = [];
  const nextChosen: number[] = [];
  for (let prim = 0; prim < prims; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (isFace[prim] === 0) {
      for (let v = start; v < end; v++) {
        newVertexPoint.push(vertexPoint[v] as number);
        vertexMix.add(new Map([[v, 1]]));
      }
      starts.push(newVertexPoint.length);
      closed.push(primClosed[prim] as number);
      primSources.push(prim);
      nextChosen.push(0);
      continue;
    }
    const n = end - start;
    const centre: Weights = new Map();
    for (let v = start; v < end; v++) addWeight(centre, v, 1 / n);
    for (let i = 0; i < n; i++) {
      const v = start + i;
      const after = start + ((i + 1) % n);
      const before = start + ((i + n - 1) % n);
      const p = vertexPoint[v] as number;
      const pAfter = vertexPoint[after] as number;
      const pBefore = vertexPoint[before] as number;
      newVertexPoint.push(p, edgeRow.get(edgeKey(p, pAfter)) ?? p, faceRow.get(prim) as number, edgeRow.get(edgeKey(pBefore, p)) ?? p);
      vertexMix.add(new Map([[v, 1]]));
      vertexMix.add(new Map([[v, 0.5], [after, 0.5]]));
      vertexMix.add(centre);
      vertexMix.add(new Map([[before, 0.5], [v, 0.5]]));
      starts.push(newVertexPoint.length);
      closed.push(1);
      primSources.push(prim);
      nextChosen.push(1);
    }
  }

  return {
    geometry: {
      ...geometry,
      points: mixTable(geometry.points, mix.build()),
      vertices: mixTable(geometry.vertices, vertexMix.build()),
      primitives: gatherTable(geometry.primitives, Int32Array.from(primSources)),
      vertexPoint: Int32Array.from(newVertexPoint),
      primStart: Int32Array.from(starts),
      primClosed: Uint8Array.from(closed),
    },
    chosen: chosen === undefined ? undefined : Uint8Array.from(nextChosen),
  };
}
