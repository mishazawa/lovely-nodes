// UV projection (ADR 0025): each vertex's uv from where its point sits in a projection
// frame. Planar looks down the frame's Z, cylindrical and spherical wrap around its Y,
// box picks per polygon the frame axis its normal is closest to. The frame is placed by
// a centre, a rotation and a size: a point at the centre lands on (0.5, 0.5), and a
// planar or box projection of size 1 maps a unit square onto 0..1.
import { getAttribute, positions, type Geometry } from "./geometry.js";
import { polygonNormal } from "./polygonNormal.js";
import { eulerRotation, type RotateOrder, type Vector3 } from "./transformMatrix.js";

export type UvProjection = "planar" | "cylindrical" | "spherical" | "box";

export type UvFrame = {
  readonly center: Vector3;
  /** Degrees about X, Y and Z, in `rotateOrder`. */
  readonly rotate: Vector3;
  readonly rotateOrder: RotateOrder;
  /** The projection's size along the frame's X, Y and Z; a zero component counts as 1. */
  readonly size: Vector3;
};

export type UvProjectOptions = {
  readonly projection: UvProjection;
  readonly frame: UvFrame;
  /** One byte per primitive, 1 for those projected; undefined: all. */
  readonly primitives?: Uint8Array;
  /** Cylindrical and spherical: a polygon crossing the seam (u = 0 and 1) gets its u made whole. */
  readonly fixSeams: boolean;
};

const TAU = Math.PI * 2;

/**
 * Vertex uv rows (`u v 0`, three floats each) for every vertex: projected for the chosen
 * primitives, `base` (the uv to keep, three floats per vertex) for the rest.
 */
export function projectUvs(geometry: Geometry, options: UvProjectOptions, base: Float32Array): Float32Array {
  const out = base.slice();
  const p = positions(geometry).values;
  const { primStart, vertexPoint } = geometry;
  const toLocal = localTransform(options.frame);
  const local = new Float32Array(3);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    if (options.primitives !== undefined && options.primitives[prim] !== 1) continue;
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (end === start) continue;
    if (options.projection === "box") {
      projectBoxPolygon(p, vertexPoint, start, end, toLocal, out);
      continue;
    }
    for (let v = start; v < end; v++) {
      toLocal(p, vertexPoint[v] as number, local);
      const x = local[0] as number, y = local[1] as number, z = local[2] as number;
      let u: number;
      let w: number;
      if (options.projection === "planar") {
        u = x + 0.5;
        w = y + 0.5;
      } else {
        u = Math.atan2(x, z) / TAU + 0.5;
        w = options.projection === "cylindrical" ? y + 0.5 : Math.atan2(y, Math.hypot(x, z)) / Math.PI + 0.5;
      }
      out[v * 3] = u;
      out[v * 3 + 1] = w;
      out[v * 3 + 2] = 0;
    }
    if (options.projection !== "planar") wrapPolygon(geometry, p, start, end, toLocal, options.fixSeams, out);
  }
  return out;
}

/** Writes a point's position in the frame, divided by the size, into `out`. */
type ToLocal = (p: Float32Array, point: number, out: Float32Array) => void;

function localTransform(frame: UvFrame): ToLocal {
  // Row vectors (p * m): the frame's axes are the rows of the rotation, so a point's
  // coordinates along them are p times the transpose.
  const r = eulerRotation(frame.rotate, frame.rotateOrder);
  const r0 = r[0] as number, r1 = r[1] as number, r2 = r[2] as number;
  const r4 = r[4] as number, r5 = r[5] as number, r6 = r[6] as number;
  const r8 = r[8] as number, r9 = r[9] as number, r10 = r[10] as number;
  const [cx, cy, cz] = frame.center;
  const sx = frame.size[0] === 0 ? 1 : frame.size[0];
  const sy = frame.size[1] === 0 ? 1 : frame.size[1];
  const sz = frame.size[2] === 0 ? 1 : frame.size[2];
  return (p, point, out) => {
    const x = (p[point * 3] as number) - cx;
    const y = (p[point * 3 + 1] as number) - cy;
    const z = (p[point * 3 + 2] as number) - cz;
    out[0] = (x * r0 + y * r1 + z * r2) / sx;
    out[1] = (x * r4 + y * r5 + z * r6) / sy;
    out[2] = (x * r8 + y * r9 + z * r10) / sz;
  };
}

/**
 * Cylindrical and spherical: a corner on the axis (a pole) has no angle of its own and
 * takes the mean u of the polygon's other corners; with `fixSeams`, a polygon whose u
 * spans more than half a turn has its small u moved up by one, so it does not stretch
 * across the whole map.
 */
function wrapPolygon(geometry: Geometry, p: Float32Array, start: number, end: number, toLocal: ToLocal, fixSeams: boolean, out: Float32Array): void {
  const local = new Float32Array(3);
  const onAxis = new Uint8Array(end - start);
  let axisCorners = 0;
  for (let v = start; v < end; v++) {
    toLocal(p, geometry.vertexPoint[v] as number, local);
    if (Math.hypot(local[0] as number, local[2] as number) < 1e-9) {
      onAxis[v - start] = 1;
      axisCorners++;
    }
  }
  let low = Infinity;
  let high = -Infinity;
  for (let v = start; v < end; v++) {
    if (onAxis[v - start] === 1) continue;
    low = Math.min(low, out[v * 3] as number);
    high = Math.max(high, out[v * 3] as number);
  }
  if (fixSeams && high - low > 0.5) {
    for (let v = start; v < end; v++) if (onAxis[v - start] === 0 && (out[v * 3] as number) < 0.5) out[v * 3] = (out[v * 3] as number) + 1;
  }
  if (axisCorners === 0 || axisCorners === end - start) return;
  let sum = 0;
  for (let v = start; v < end; v++) if (onAxis[v - start] === 0) sum += out[v * 3] as number;
  const mean = sum / (end - start - axisCorners);
  for (let v = start; v < end; v++) if (onAxis[v - start] === 1) out[v * 3] = mean;
}

/**
 * Box: the polygon is projected along the frame axis its normal is closest to, turned
 * so a face is not mirrored seen from outside (+Z: u = x, v = y; −Z: u = −x; +X: u = −z;
 * −X: u = z; +Y: u = x, v = −z; −Y: v = z).
 */
function projectBoxPolygon(p: Float32Array, vertexPoint: Int32Array, start: number, end: number, toLocal: ToLocal, out: Float32Array): void {
  const count = end - start;
  const corners = new Float32Array(count * 3);
  const local = new Float32Array(3);
  for (let i = 0; i < count; i++) {
    toLocal(p, vertexPoint[start + i] as number, local);
    corners.set(local, i * 3);
  }
  const indices = new Int32Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  const [nx, ny, nz] = polygonNormal(corners, indices, 0, count);
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  for (let i = 0; i < count; i++) {
    const x = corners[i * 3] as number, y = corners[i * 3 + 1] as number, z = corners[i * 3 + 2] as number;
    let u: number;
    let w: number;
    if (az >= ax && az >= ay) {
      u = nz >= 0 ? x : -x;
      w = y;
    } else if (ax >= ay) {
      u = nx >= 0 ? -z : z;
      w = y;
    } else {
      u = x;
      w = ny >= 0 ? -z : z;
    }
    const v = start + i;
    out[v * 3] = u + 0.5;
    out[v * 3 + 1] = w + 0.5;
    out[v * 3 + 2] = 0;
  }
}

/**
 * The uv a UV node starts from (ADR 0025): three floats per vertex, the vertex `uv` if
 * there is one, else the point `uv` of each vertex's point, else zeros.
 */
export function vertexUvBase(geometry: Geometry): Float32Array {
  const vertexUv = getAttribute(geometry, "vertex", "uv");
  if (vertexUv !== undefined && vertexUv.type !== "int" && vertexUv.type !== "string") return rowsOfThree(vertexUv.values, vertexUv.values.length / Math.max(1, geometry.vertices.count), geometry.vertices.count);
  const out = new Float32Array(geometry.vertices.count * 3);
  const pointUv = getAttribute(geometry, "point", "uv");
  if (pointUv === undefined || pointUv.type === "int" || pointUv.type === "string") return out;
  const size = geometry.points.count === 0 ? 0 : pointUv.values.length / geometry.points.count;
  for (let v = 0; v < geometry.vertices.count; v++) {
    const point = geometry.vertexPoint[v] as number;
    for (let c = 0; c < Math.min(size, 3); c++) out[v * 3 + c] = pointUv.values[point * size + c] as number;
  }
  return out;
}

/** `values` of `size` floats per row as three per row: cut or padded with zeros. */
function rowsOfThree(values: Float32Array, size: number, rows: number): Float32Array {
  if (size === 3) return values.slice();
  const out = new Float32Array(rows * 3);
  for (let row = 0; row < rows; row++) for (let c = 0; c < Math.min(size, 3); c++) out[row * 3 + c] = values[row * size + c] as number;
  return out;
}
