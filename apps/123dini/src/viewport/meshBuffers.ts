// Geometry → the flat arrays the GPU draws: shaded triangles, edge lines, open
// polylines and loose points. Pure, so it is tested headless. Decisions (ADR 0006,
// ADR 0014): closed polygons are ear-clipped (`triangulate`, right for concave ones)
// and filled; a closed polygon of two vertices is one edge, one of one vertex is
// nothing; open polylines are drawn as lines, never filled; points no vertex refers
// to are drawn as dots. A corner's normal is the vertex `N`, else the point `N`, else
// the polygon's flat normal; its colour is `Cd` of the vertex, point, primitive or
// detail, the first that has it, else the default.
import { geometryEdges, normalizePairs, polygonNormal, positions, triangulate, triangulatePolygon, type Geometry } from "../geometry/index.js";
import { cornerRow, cornerSource, type CornerSource } from "./cornerAttributes.js";

/** The colour of a face with no `Cd`. */
export const DEFAULT_FACE_COLOR: readonly [number, number, number] = [0.72, 0.74, 0.78];
/** The colour of an open polyline with no `Cd`: light, to stand out against the background. */
export const DEFAULT_CURVE_COLOR: readonly [number, number, number] = [0.85, 0.87, 0.9];

export type MeshBuffers = {
  /** Triangle corners, `xyz` each, three corners per triangle. */
  readonly trianglePositions: Float32Array;
  /** One normal per triangle corner, `xyz` each. */
  readonly triangleNormals: Float32Array;
  /** One colour per triangle corner, `rgb` each. */
  readonly triangleColors: Float32Array;
  /** Line segment ends, `xyz` each, two per segment: every closed polygon's edge once. */
  readonly edgePositions: Float32Array;
  /** Open polyline segment ends, `xyz` each, two per segment. */
  readonly curvePositions: Float32Array;
  /** One colour per curve segment end, `rgb` each. */
  readonly curveColors: Float32Array;
  /** Points no vertex refers to, `xyz` each. */
  readonly loosePointPositions: Float32Array;
  /** Every point, `xyz` each (the P column itself), for the Points display option (ADR 0018). */
  readonly allPointPositions: Float32Array;
};

/** The draw buffers of a geometry. The geometry is only read. */
export function meshBuffers(geometry: Geometry): MeshBuffers {
  const p = positions(geometry).values;
  const { primStart, vertexPoint } = geometry;
  const triangles = triangulate(geometry);
  const corners = triangles.vertices.length;
  const normal = cornerSource(geometry, "N", ["vertex", "point"]);
  const color = cornerSource(geometry, "Cd", ["vertex", "point", "primitive", "detail"]);

  const trianglePositions = new Float32Array(corners * 3);
  const triangleNormals = new Float32Array(corners * 3);
  const triangleColors = new Float32Array(corners * 3);
  let flatPrim = -1;
  let fx = 0, fy = 0, fz = 0;
  const [dr, dg, db] = DEFAULT_FACE_COLOR;
  for (let corner = 0; corner < corners; corner++) {
    const vertex = triangles.vertices[corner] as number;
    const prim = triangles.primitives[(corner / 3) | 0] as number;
    const at = corner * 3;
    copyRow(p, vertexPoint[vertex] as number, trianglePositions, at);
    if (normal !== undefined) {
      copyRow(normal.values, cornerRow(normal, geometry, vertex, prim), triangleNormals, at);
    } else {
      if (prim !== flatPrim) {
        [fx, fy, fz] = polygonNormal(p, vertexPoint, primStart[prim] as number, primStart[prim + 1] as number);
        flatPrim = prim;
      }
      triangleNormals[at] = fx;
      triangleNormals[at + 1] = fy;
      triangleNormals[at + 2] = fz;
    }
    if (color === undefined) {
      triangleColors[at] = dr;
      triangleColors[at + 1] = dg;
      triangleColors[at + 2] = db;
    } else {
      copyRow(color.values, cornerRow(color, geometry, vertex, prim), triangleColors, at);
    }
  }

  const curves = curveSegments(geometry);
  return {
    trianglePositions,
    triangleNormals,
    triangleColors,
    edgePositions: edgeSegments(geometry, p),
    curvePositions: positionsOfVertices(geometry, p, curves),
    curveColors: colorsOfVertices(geometry, color, curves),
    loosePointPositions: loosePoints(geometry, p),
    allPointPositions: p,
  };
}

function copyRow(from: Float32Array, row: number, to: Float32Array, at: number): void {
  to[at] = from[row * 3] as number;
  to[at + 1] = from[row * 3 + 1] as number;
  to[at + 2] = from[row * 3 + 2] as number;
}

function writeColor(
  color: CornerSource | undefined,
  geometry: Geometry,
  vertex: number,
  prim: number,
  fallback: readonly number[],
  out: Float32Array,
  at: number,
): void {
  if (color === undefined) out.set(fallback, at);
  else copyRow(color.values, cornerRow(color, geometry, vertex, prim), out, at);
}

/** Every closed polygon edge once, as point pairs; an edge shared by two polygons is drawn once. */
function edgeSegments(geometry: Geometry, p: Float32Array): Float32Array {
  const { primStart, vertexPoint, primClosed } = geometry;
  // At most one pair per vertex; `normalizePairs` drops the repeats, linear in the pairs.
  const pairs = new Int32Array(vertexPoint.length * 2);
  let n = 0;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    if (primClosed[prim] === 0) continue;
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const corners = end - start;
    if (corners < 2) continue;
    // A two-vertex polygon is one segment, not a segment there and back.
    const last = corners === 2 ? end - 1 : end;
    for (let v = start; v < last; v++) {
      pairs[n++] = vertexPoint[v] as number;
      pairs[n++] = vertexPoint[v + 1 < end ? v + 1 : start] as number;
    }
  }
  const ends = normalizePairs(pairs.subarray(0, n));
  const out = new Float32Array(ends.length * 3);
  for (let i = 0; i < ends.length; i++) copyRow(p, ends[i] as number, out, i * 3);
  return out;
}

/** The segments of every open polyline, as pairs of (vertex, primitive): consecutive corners, not wrapping. */
function curveSegments(geometry: Geometry): { vertices: number[]; prims: number[] } {
  const { primStart, primClosed } = geometry;
  const vertices: number[] = [];
  const prims: number[] = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    if (primClosed[prim] === 1) continue;
    const end = primStart[prim + 1] as number;
    for (let v = primStart[prim] as number; v + 1 < end; v++) {
      vertices.push(v, v + 1);
      prims.push(prim, prim);
    }
  }
  return { vertices, prims };
}

function positionsOfVertices(geometry: Geometry, p: Float32Array, segments: { vertices: number[] }): Float32Array {
  const out = new Float32Array(segments.vertices.length * 3);
  for (let i = 0; i < segments.vertices.length; i++) copyRow(p, geometry.vertexPoint[segments.vertices[i] as number] as number, out, i * 3);
  return out;
}

function colorsOfVertices(geometry: Geometry, color: CornerSource | undefined, segments: { vertices: number[]; prims: number[] }): Float32Array {
  const out = new Float32Array(segments.vertices.length * 3);
  for (let i = 0; i < segments.vertices.length; i++) {
    writeColor(color, geometry, segments.vertices[i] as number, segments.prims[i] as number, DEFAULT_CURVE_COLOR, out, i * 3);
  }
  return out;
}

function loosePoints(geometry: Geometry, p: Float32Array): Float32Array {
  const used = new Uint8Array(geometry.points.count);
  for (let v = 0; v < geometry.vertexPoint.length; v++) used[geometry.vertexPoint[v] as number] = 1;
  let count = 0;
  for (let point = 0; point < used.length; point++) if (used[point] === 0) count++;
  const out = new Float32Array(count * 3);
  let at = 0;
  for (let point = 0; point < used.length; point++) {
    if (used[point] === 1) continue;
    copyRow(p, point, out, at);
    at += 3;
  }
  return out;
}

/** What the viewport draws over the selected elements: their polygons' triangles, their polylines' segments, or the points. */
export type HighlightBuffers = {
  readonly trianglePositions: Float32Array;
  readonly linePositions: Float32Array;
  readonly pointPositions: Float32Array;
};

export const NO_HIGHLIGHT: HighlightBuffers = {
  trianglePositions: new Float32Array(0),
  linePositions: new Float32Array(0),
  pointPositions: new Float32Array(0),
};

/** The highlight of selected primitives (triangulated as drawn; polylines as lines) or points; numbers past the end are skipped. */
export function highlightBuffers(geometry: Geometry, type: "point" | "primitive" | "edge", selected: readonly number[]): HighlightBuffers {
  const p = positions(geometry).values;
  if (type === "edge") {
    const edges = geometryEdges(geometry);
    const chosen = selected.filter((e) => e >= 0 && e * 2 < edges.length);
    const out = new Float32Array(chosen.length * 6);
    chosen.forEach((e, i) => {
      copyRow(p, edges[e * 2] as number, out, i * 6);
      copyRow(p, edges[e * 2 + 1] as number, out, i * 6 + 3);
    });
    return { ...NO_HIGHLIGHT, linePositions: out };
  }
  if (type === "point") {
    const points = selected.filter((point) => point >= 0 && point < geometry.points.count);
    const out = new Float32Array(points.length * 3);
    points.forEach((point, i) => copyRow(p, point, out, i * 3));
    return { ...NO_HIGHLIGHT, pointPositions: out };
  }
  const { primStart, vertexPoint, primClosed } = geometry;
  const triangleVertices: number[] = [];
  const lineVertices: number[] = [];
  for (const prim of selected) {
    if (prim < 0 || prim >= geometry.primitives.count) continue;
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const closed = primClosed[prim] === 1;
    if (closed && end - start >= 3) triangulatePolygon(p, vertexPoint, start, end, triangleVertices);
    // Open polylines, and closed two-corner polygons, highlight as lines.
    else if (end - start >= 2) for (let v = start; v + 1 < end; v++) lineVertices.push(v, v + 1);
  }
  const vertexPositions = (vertices: number[]) => {
    const out = new Float32Array(vertices.length * 3);
    vertices.forEach((v, i) => copyRow(p, vertexPoint[v] as number, out, i * 3));
    return out;
  };
  return { trianglePositions: vertexPositions(triangleVertices), linePositions: vertexPositions(lineVertices), pointPositions: new Float32Array(0) };
}
