// Geometry → the flat arrays the GPU draws: shaded triangles, edge lines, open
// polylines and loose points. Pure, so it is tested headless. Decisions (ADR 0006,
// ADR 0014): closed polygons are ear-clipped (`triangulate`, right for concave ones)
// and filled; a closed polygon of two vertices is one edge, one of one vertex is
// nothing; open polylines are drawn as lines, never filled; points no vertex refers
// to are drawn as dots. A corner's normal is the vertex `N`, else the point `N`, else
// the polygon's flat normal; its colour is `Cd` of the vertex, point, primitive or
// detail, the first that has it, else the default; its uv is the vertex `uv`, else the
// point one, for the checker (ADR 0025).
import { geometryEdges, pairRuns, polygonNormal, positions, triangulateFacing, triangulatePolygon, type Geometry } from "../geometry/index.js";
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
  /** One uv per triangle corner, `uv` each; empty when the geometry has no vector `uv`. */
  readonly triangleUvs: Float32Array;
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
  const { primStart, vertexPoint, primClosed } = geometry;
  const prims = geometry.primitives.count;
  const normal = cornerSource(geometry, "N", ["vertex", "point"]);
  const color = cornerSource(geometry, "Cd", ["vertex", "point", "primitive", "detail"]);
  const uv = cornerSource(geometry, "uv", ["vertex", "point"]);

  // Every closed polygon of n >= 3 corners gives n - 2 triangles (`triangulatePolygon`).
  let corners = 0;
  for (let prim = 0; prim < prims; prim++) {
    const n = (primStart[prim + 1] as number) - (primStart[prim] as number);
    if (primClosed[prim] === 1 && n >= 3) corners += (n - 2) * 3;
  }
  const trianglePositions = new Float32Array(corners * 3);
  const triangleNormals = new Float32Array(corners * 3);
  const triangleColors = new Float32Array(corners * 3);
  const triangleUvs = new Float32Array(uv === undefined ? 0 : corners * 2);
  const uvValues = uv?.values;
  const uvBy = uv === undefined ? -1 : rowKind(uv);
  const normalValues = normal?.values;
  const normalBy = normal === undefined ? -1 : rowKind(normal);
  const colorValues = color?.values;
  const colorBy = color === undefined ? -1 : rowKind(color);
  // Primitive by primitive, as `triangulate` does, so a polygon's flat normal is computed
  // once and serves both its triangulation and, with no `N`, its corners' normals.
  // One polygon's triangle corners (`triangulateFacing`), grown for a polygon with more.
  let triangle = new Int32Array(48);
  let at = 0;
  for (let prim = 0; prim < prims; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (primClosed[prim] === 0 || end - start < 3) continue;
    let fx = 0, fy = 0, fz = 0;
    if (normalValues === undefined || end - start > 3) [fx, fy, fz] = polygonNormal(p, vertexPoint, start, end);
    if (triangle.length < (end - start - 2) * 3) triangle = new Int32Array((end - start - 2) * 3);
    const count = triangulateFacing(p, vertexPoint, start, end, fx, fy, fz, triangle, 0);
    for (let i = 0; i < count; i++) {
      const vertex = triangle[i] as number;
      const point = vertexPoint[vertex] as number;
      let from = point * 3;
      trianglePositions[at] = p[from] as number;
      trianglePositions[at + 1] = p[from + 1] as number;
      trianglePositions[at + 2] = p[from + 2] as number;
      if (normalValues === undefined) {
        triangleNormals[at] = fx;
        triangleNormals[at + 1] = fy;
        triangleNormals[at + 2] = fz;
      } else {
        from = cornerRowOf(normalBy, vertex, point, prim) * 3;
        triangleNormals[at] = normalValues[from] as number;
        triangleNormals[at + 1] = normalValues[from + 1] as number;
        triangleNormals[at + 2] = normalValues[from + 2] as number;
      }
      if (colorValues !== undefined) {
        from = cornerRowOf(colorBy, vertex, point, prim) * 3;
        triangleColors[at] = colorValues[from] as number;
        triangleColors[at + 1] = colorValues[from + 1] as number;
        triangleColors[at + 2] = colorValues[from + 2] as number;
      }
      if (uvValues !== undefined) {
        from = cornerRowOf(uvBy, vertex, point, prim) * 3;
        triangleUvs[(at / 3) * 2] = uvValues[from] as number;
        triangleUvs[(at / 3) * 2 + 1] = uvValues[from + 1] as number;
      }
      at += 3;
    }
  }

  if (colorValues === undefined) fillRepeated(triangleColors, DEFAULT_FACE_COLOR);

  const curves = curveSegments(geometry);
  return {
    trianglePositions,
    triangleNormals,
    triangleColors,
    triangleUvs,
    edgePositions: edgeSegments(geometry, p),
    curvePositions: positionsOfVertices(geometry, p, curves),
    curveColors: colorsOfVertices(geometry, color, curves),
    loosePointPositions: loosePoints(geometry, p),
    allPointPositions: p,
  };
}

const BY_VERTEX = 0;
const BY_POINT = 1;
const BY_PRIMITIVE = 2;
const BY_DETAIL = 3;

/** `cornerRow`'s table as a small number, so the per-corner loop compares integers. */
function rowKind(source: CornerSource): number {
  switch (source.by) {
    case "vertex":
      return BY_VERTEX;
    case "point":
      return BY_POINT;
    case "primitive":
      return BY_PRIMITIVE;
    case "detail":
      return BY_DETAIL;
  }
}

/** The row `cornerRow` gives, from the corner's vertex, point and primitive already at hand. */
function cornerRowOf(kind: number, vertex: number, point: number, prim: number): number {
  if (kind === BY_VERTEX) return vertex;
  if (kind === BY_POINT) return point;
  if (kind === BY_PRIMITIVE) return prim;
  return 0;
}

/** Fills `out` with `pattern` over and over, by doubling copies: a few memory moves, not one write per value. */
function fillRepeated(out: Float32Array, pattern: readonly number[]): void {
  if (out.length < pattern.length) return;
  out.set(pattern, 0);
  for (let filled = pattern.length; filled < out.length; filled *= 2) out.copyWithin(filled, 0, Math.min(filled, out.length - filled));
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
  // At most one pair per vertex; `pairRuns` drops the repeats, linear in the pairs.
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
  const { start, partners } = pairRuns(pairs.subarray(0, n));
  const out = new Float32Array(partners.length * 6);
  let at = 0;
  for (let low = 0; low + 1 < start.length; low++) {
    for (let i = start[low] as number; i < (start[low + 1] as number); i++) {
      copyRow(p, low, out, at);
      copyRow(p, partners[i] as number, out, at + 3);
      at += 6;
    }
  }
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
