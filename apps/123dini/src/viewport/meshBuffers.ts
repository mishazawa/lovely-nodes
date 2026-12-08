// Geometry → the flat arrays the GPU draws: shaded triangles, edge lines and loose
// points. Pure, so it is tested headless. Decisions (ADR 0006): every polygon is
// fan-triangulated from its first corner (right for convex polygons) and gets one flat
// normal, so triangles do not share corners; a polygon of two vertices is a line, one
// of one vertex is nothing; points no vertex refers to are drawn as dots.
import { positions, type Geometry } from "../geometry/index.js";

export type MeshBuffers = {
  /** Triangle corners, `xyz` each, three corners per triangle. */
  readonly trianglePositions: Float32Array;
  /** One flat normal per triangle corner (the polygon's), `xyz` each. */
  readonly triangleNormals: Float32Array;
  /** Line segment ends, `xyz` each, two per segment: every polygon edge once. */
  readonly edgePositions: Float32Array;
  /** Points no vertex refers to, `xyz` each. */
  readonly loosePointPositions: Float32Array;
};

/** The flat normal of a polygon by Newell's method: robust for non-planar polygons; zero for a degenerate one. */
export function polygonNormal(p: Float32Array, vertexPoint: Int32Array, start: number, end: number): [number, number, number] {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let v = start; v < end; v++) {
    const a = (vertexPoint[v] as number) * 3;
    const b = (vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
    const ax = p[a] as number;
    const ay = p[a + 1] as number;
    const az = p[a + 2] as number;
    const bx = p[b] as number;
    const by = p[b + 1] as number;
    const bz = p[b + 2] as number;
    nx += (ay - by) * (az + bz);
    ny += (az - bz) * (ax + bx);
    nz += (ax - bx) * (ay + by);
  }
  const length = Math.hypot(nx, ny, nz);
  if (length === 0) return [0, 0, 0];
  return [nx / length, ny / length, nz / length];
}

/** The draw buffers of a geometry. The geometry is only read. */
export function meshBuffers(geometry: Geometry): MeshBuffers {
  const p = positions(geometry).values;
  const { primStart, vertexPoint } = geometry;
  const prims = geometry.primitives.count;

  let triangleCount = 0;
  for (let prim = 0; prim < prims; prim++) {
    const corners = (primStart[prim + 1] as number) - (primStart[prim] as number);
    if (corners >= 3) triangleCount += corners - 2;
  }

  const trianglePositions = new Float32Array(triangleCount * 9);
  const triangleNormals = new Float32Array(triangleCount * 9);
  let t = 0;
  for (let prim = 0; prim < prims; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (end - start < 3) continue;
    const [nx, ny, nz] = polygonNormal(p, vertexPoint, start, end);
    for (let v = start + 1; v < end - 1; v++) {
      const corners = [vertexPoint[start] as number, vertexPoint[v] as number, vertexPoint[v + 1] as number];
      for (const point of corners) {
        trianglePositions[t] = p[point * 3] as number;
        trianglePositions[t + 1] = p[point * 3 + 1] as number;
        trianglePositions[t + 2] = p[point * 3 + 2] as number;
        triangleNormals[t] = nx;
        triangleNormals[t + 1] = ny;
        triangleNormals[t + 2] = nz;
        t += 3;
      }
    }
  }

  return {
    trianglePositions,
    triangleNormals,
    edgePositions: edgeSegments(geometry, p),
    loosePointPositions: loosePoints(geometry, p),
  };
}

/** Every polygon edge once, as point pairs; an edge shared by two polygons is drawn once. */
function edgeSegments(geometry: Geometry, p: Float32Array): Float32Array {
  const { primStart, vertexPoint } = geometry;
  const seen = new Set<number>();
  const pointCount = geometry.points.count;
  const ends: number[] = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const corners = end - start;
    if (corners < 2) continue;
    // A two-vertex polygon is one segment, not a segment there and back.
    const last = corners === 2 ? end - 1 : end;
    for (let v = start; v < last; v++) {
      const a = vertexPoint[v] as number;
      const b = vertexPoint[v + 1 < end ? v + 1 : start] as number;
      if (a === b) continue;
      const key = a < b ? a * pointCount + b : b * pointCount + a;
      if (seen.has(key)) continue;
      seen.add(key);
      ends.push(a, b);
    }
  }
  const out = new Float32Array(ends.length * 3);
  for (let i = 0; i < ends.length; i++) {
    const point = ends[i] as number;
    out[i * 3] = p[point * 3] as number;
    out[i * 3 + 1] = p[point * 3 + 1] as number;
    out[i * 3 + 2] = p[point * 3 + 2] as number;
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
    out[at] = p[point * 3] as number;
    out[at + 1] = p[point * 3 + 1] as number;
    out[at + 2] = p[point * 3 + 2] as number;
    at += 3;
  }
  return out;
}
