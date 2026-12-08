// Polygon and point normals computed from positions, for operations that need a
// facing (Group by normal) and the viewport's flat shading.
import { positions, type Geometry } from "./geometry.js";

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
  const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (length === 0) return [0, 0, 0];
  return [nx / length, ny / length, nz / length];
}

/** One flat normal per primitive, `xyz` each (`polygonNormal`); zero for a degenerate or empty primitive. */
export function primitiveNormals(geometry: Geometry): Float32Array {
  const p = positions(geometry).values;
  const { primStart, vertexPoint } = geometry;
  const out = new Float32Array(geometry.primitives.count * 3);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const [x, y, z] = polygonNormal(p, vertexPoint, primStart[prim] as number, primStart[prim + 1] as number);
    out[prim * 3] = x;
    out[prim * 3 + 1] = y;
    out[prim * 3 + 2] = z;
  }
  return out;
}

/**
 * One normal per point, `xyz` each: the point attribute `N` when there is a vector one,
 * else the normalized sum of the normals of the primitives using the point (zero for a
 * point no primitive uses).
 */
export function pointNormals(geometry: Geometry): Float32Array {
  const n = geometry.points.attributes.get("N");
  if (n !== undefined && n.type === "vector") return n.values;
  const prims = primitiveNormals(geometry);
  const { primStart, vertexPoint } = geometry;
  const out = new Float32Array(geometry.points.count * 3);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      const point = vertexPoint[v] as number;
      out[point * 3] = (out[point * 3] as number) + (prims[prim * 3] as number);
      out[point * 3 + 1] = (out[point * 3 + 1] as number) + (prims[prim * 3 + 1] as number);
      out[point * 3 + 2] = (out[point * 3 + 2] as number) + (prims[prim * 3 + 2] as number);
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const x = out[i] as number, y = out[i + 1] as number, z = out[i + 2] as number;
    const length = Math.sqrt(x * x + y * y + z * z);
    if (length === 0) continue;
    out[i] = (out[i] as number) / length;
    out[i + 1] = (out[i + 1] as number) / length;
    out[i + 2] = (out[i + 2] as number) / length;
  }
  return out;
}
