// Measuring primitives and bounds: polygon areas, perimeters (polyline lengths), the
// bounding box of points.
import { positions, type Geometry } from "./geometry.js";

/** Per primitive, its area: half the length of the Newell normal of a closed polygon; 0 for polylines. */
export function primitiveAreas(geometry: Geometry): Float32Array {
  const p = positions(geometry).values;
  const out = new Float32Array(geometry.primitives.count);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim] as number;
    const end = geometry.primStart[prim + 1] as number;
    if (geometry.primClosed[prim] !== 1 || end - start < 3) continue;
    let nx = 0, ny = 0, nz = 0;
    for (let v = start; v < end; v++) {
      const a = (geometry.vertexPoint[v] as number) * 3;
      const b = (geometry.vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
      const ax = p[a] as number, ay = p[a + 1] as number, az = p[a + 2] as number;
      const bx = p[b] as number, by = p[b + 1] as number, bz = p[b + 2] as number;
      nx += (ay - by) * (az + bz);
      ny += (az - bz) * (ax + bx);
      nz += (ax - bx) * (ay + by);
    }
    out[prim] = Math.hypot(nx, ny, nz) / 2;
  }
  return out;
}

/** Per primitive, the length round its edges: a closed polygon's perimeter, an open polyline's length. */
export function primitivePerimeters(geometry: Geometry): Float32Array {
  const p = positions(geometry).values;
  const out = new Float32Array(geometry.primitives.count);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim] as number;
    const end = geometry.primStart[prim + 1] as number;
    const closed = geometry.primClosed[prim] === 1 && end - start >= 3;
    let length = 0;
    for (let v = start; v < end; v++) {
      if (v + 1 >= end && !closed) break;
      const a = (geometry.vertexPoint[v] as number) * 3;
      const b = (geometry.vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
      length += Math.hypot((p[a] as number) - (p[b] as number), (p[a + 1] as number) - (p[b + 1] as number), (p[a + 2] as number) - (p[b + 2] as number));
    }
    out[prim] = length;
  }
  return out;
}

/** The box round the points (those set in `points` when given), or undefined when there are none. */
export function pointBounds(geometry: Geometry, points?: Uint8Array): { readonly min: [number, number, number]; readonly max: [number, number, number] } | undefined {
  const p = positions(geometry).values;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (let point = 0; point < geometry.points.count; point++) {
    if (points !== undefined && points[point] !== 1) continue;
    any = true;
    for (let c = 0; c < 3; c++) {
      const value = p[point * 3 + c] as number;
      if (value < min[c]!) min[c] = value;
      if (value > max[c]!) max[c] = value;
    }
  }
  return any ? { min, max } : undefined;
}
