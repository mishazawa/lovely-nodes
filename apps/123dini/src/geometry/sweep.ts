// Sweeping: a cross section carried along backbone curves. At each backbone point a
// frame (side X, up Y, tangent Z) places the section: its local x, y and z go along
// the frame's X, Y and Z. Frames are parallel-transported from the first point, so the
// section does not twist on its own; a closed backbone has the mismatch spread over it
// so its ends meet. A point `up` (else `N`) on the backbone sets Y where it is given.
// Rows of the result follow the backbone, columns the section; quads face outward for
// a section wound counter-clockwise seen from the tangent.
import { getAttribute, positions, type Geometry } from "./geometry.js";
import { polygonGeometry } from "./polygonGeometry.js";

type Vec = [number, number, number];

/** A cross section: points in its local frame, `xyz` each, and whether it is closed. */
export type SweepSection = { readonly points: readonly number[]; readonly closed: boolean };

export type SweepOptions = {
  /** Uniform scale of the section. */
  readonly scale: number;
  /** Degrees the section turns from the first backbone point to the last, by distance along the curve. */
  readonly twist: number;
  /** Degrees the section is turned about the tangent everywhere. */
  readonly roll: number;
  /** Close a closed section on an open backbone with a polygon at each end. */
  readonly capEnds: boolean;
};

/** Per backbone point: where it is, the frame there and the distance along the curve to it. */
export type CurveFrames = {
  readonly origins: Vec[];
  readonly xs: Vec[];
  readonly ys: Vec[];
  readonly zs: Vec[];
  /** Distance along the curve from the first point; `length` is the whole curve's (closing segment included when closed). */
  readonly distances: number[];
  readonly length: number;
};

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaled = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(a[0], a[1], a[2]);
  return length === 0 ? [0, 0, 0] : scaled(a, 1 / length);
};
/** `a` with its part along unit `n` removed, made unit; zero when nothing is left. */
const perpendicular = (a: Vec, n: Vec): Vec => {
  const out = sub(a, scaled(n, dot(a, n)));
  return Math.hypot(out[0], out[1], out[2]) < 1e-9 ? [0, 0, 0] : unit(out);
};
const isZero = (a: Vec) => a[0] === 0 && a[1] === 0 && a[2] === 0;
/** `v` turned by `angle` radians about unit `axis` (Rodrigues). */
const rotate = (v: Vec, axis: Vec, angle: number): Vec => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = cross(axis, v);
  const d = dot(axis, v) * (1 - c);
  return [v[0] * c + k[0] * s + axis[0] * d, v[1] * c + k[1] * s + axis[1] * d, v[2] * c + k[2] * s + axis[2] * d];
};

/** Frames along a curve of `points` (at least two), with optional per-point up vectors. */
export function curveFrames(points: readonly Vec[], closed: boolean, ups?: readonly Vec[]): CurveFrames {
  const n = points.length;
  const at = (i: number) => points[((i % n) + n) % n] as Vec;
  // Tangents: the mean of the directions of the edges on either side.
  const zs: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const before = closed || i > 0 ? unit(sub(at(i), at(i - 1))) : ([0, 0, 0] as Vec);
    const after = closed || i < n - 1 ? unit(sub(at(i + 1), at(i))) : ([0, 0, 0] as Vec);
    let z = unit([before[0] + after[0], before[1] + after[1], before[2] + after[2]]);
    if (isZero(z)) z = isZero(after) ? before : after;
    zs.push(isZero(z) ? [0, 0, 1] : z);
  }
  const distances: number[] = [0];
  for (let i = 1; i < n; i++) {
    const d = sub(at(i), at(i - 1));
    distances.push((distances[i - 1] as number) + Math.hypot(d[0], d[1], d[2]));
  }
  const closing = sub(at(0), at(n - 1));
  const length = (distances[n - 1] as number) + (closed ? Math.hypot(closing[0], closing[1], closing[2]) : 0);

  // Up vectors: given ones where usable, else transported from the one before.
  const given = (i: number): Vec => (ups === undefined ? [0, 0, 0] : perpendicular(ups[i] as Vec, zs[i] as Vec));
  let first = given(0);
  if (isZero(first)) {
    const z0 = zs[0] as Vec;
    first = perpendicular([0, 1, 0], z0);
    if (isZero(first)) first = perpendicular([0, 0, -1], z0);
  }
  const ys: Vec[] = [first];
  for (let i = 0; i + 1 < n; i++) {
    const own = given(i + 1);
    ys.push(isZero(own) ? transport(at(i), at(i + 1), zs[i] as Vec, zs[i + 1] as Vec, ys[i] as Vec) : own);
  }
  if (closed && ups === undefined) {
    // Round the loop once more and spread the angle by which it misses over the curve.
    const back = transport(at(n - 1), at(0), zs[n - 1] as Vec, zs[0] as Vec, ys[n - 1] as Vec);
    const z0 = zs[0] as Vec;
    const miss = Math.atan2(dot(cross(back, first), z0), dot(back, first));
    for (let i = 1; i < n; i++) ys[i] = rotate(ys[i] as Vec, zs[i] as Vec, (miss * (distances[i] as number)) / (length || 1));
  }
  const xs = ys.map((y, i) => cross(y, zs[i] as Vec));
  return { origins: points.map((p) => [p[0], p[1], p[2]] as Vec), xs, ys, zs, distances, length };
}

/** Up vector `r` carried from a point with tangent `t0` to the next with `t1` (double reflection). */
function transport(p0: Vec, p1: Vec, t0: Vec, t1: Vec, r: Vec): Vec {
  const v1 = sub(p1, p0);
  const c1 = dot(v1, v1);
  if (c1 === 0) return perpendicular(r, t1);
  const rL = sub(r, scaled(v1, (2 / c1) * dot(v1, r)));
  const tL = sub(t0, scaled(v1, (2 / c1) * dot(v1, t0)));
  const v2 = sub(t1, tL);
  const c2 = dot(v2, v2);
  const out = c2 === 0 ? rL : sub(rL, scaled(v2, (2 / c2) * dot(v2, rL)));
  const fixed = perpendicular(out, t1);
  return isZero(fixed) ? perpendicular(r, t1) : fixed;
}

/** One section per primitive of `geometry`: its points' positions, in vertex order. */
export function sectionsFromGeometry(geometry: Geometry): SweepSection[] {
  const p = positions(geometry).values;
  const out: SweepSection[] = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const points: number[] = [];
    for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) {
      const point = (geometry.vertexPoint[v] as number) * 3;
      points.push(p[point] as number, p[point + 1] as number, p[point + 2] as number);
    }
    out.push({ points, closed: geometry.primClosed[prim] === 1 });
  }
  return out;
}

/** Point vectors of the attribute `name` if it is a point vector, else undefined. */
function pointVectors(geometry: Geometry, name: string): Vec[] | undefined {
  const attribute = getAttribute(geometry, "point", name);
  if (attribute === undefined || attribute.type !== "vector") return undefined;
  const out: Vec[] = [];
  for (let i = 0; i < geometry.points.count; i++) out.push([attribute.values[i * 3] as number, attribute.values[i * 3 + 1] as number, attribute.values[i * 3 + 2] as number]);
  return out;
}

/** Every section swept along every primitive of `backbones` with at least two points. */
export function sweepGeometry(backbones: Geometry, sections: readonly SweepSection[], options: SweepOptions): Geometry {
  const p = positions(backbones).values;
  const upAttribute = pointVectors(backbones, "up") ?? pointVectors(backbones, "N");
  const out: number[] = [];
  const vertexPoint: number[] = [];
  const primStart: number[] = [0];
  const primClosed: number[] = [];
  const addPolygon = (corners: readonly number[], isClosed: boolean) => {
    for (const corner of corners) vertexPoint.push(corner);
    primStart.push(vertexPoint.length);
    primClosed.push(isClosed ? 1 : 0);
  };
  const twist = (options.twist * Math.PI) / 180;
  const roll = (options.roll * Math.PI) / 180;

  for (let prim = 0; prim < backbones.primitives.count; prim++) {
    const start = backbones.primStart[prim] as number;
    const end = backbones.primStart[prim + 1] as number;
    if (end - start < 2) continue;
    const closedCurve = backbones.primClosed[prim] === 1 && end - start >= 3;
    const curve: Vec[] = [];
    const ups: Vec[] = [];
    for (let v = start; v < end; v++) {
      const point = backbones.vertexPoint[v] as number;
      curve.push([p[point * 3] as number, p[point * 3 + 1] as number, p[point * 3 + 2] as number]);
      if (upAttribute !== undefined) ups.push(upAttribute[point] as Vec);
    }
    const frames = curveFrames(curve, closedCurve, upAttribute === undefined ? undefined : ups);
    const rows = curve.length;

    for (const section of sections) {
      const cols = section.points.length / 3;
      if (cols < 2) continue;
      const closedSection = section.closed && cols >= 3;
      const base = out.length / 3;
      for (let i = 0; i < rows; i++) {
        const angle = roll + (frames.length === 0 ? 0 : (twist * (frames.distances[i] as number)) / frames.length);
        const z = frames.zs[i] as Vec;
        const x = rotate(frames.xs[i] as Vec, z, angle);
        const y = rotate(frames.ys[i] as Vec, z, angle);
        const o = frames.origins[i] as Vec;
        for (let j = 0; j < cols; j++) {
          const lx = (section.points[j * 3] as number) * options.scale;
          const ly = (section.points[j * 3 + 1] as number) * options.scale;
          const lz = (section.points[j * 3 + 2] as number) * options.scale;
          for (let k = 0; k < 3; k++) out.push(o[k]! + x[k]! * lx + y[k]! * ly + z[k]! * lz);
        }
      }
      const index = (i: number, j: number) => base + (i % rows) * cols + (j % cols);
      const rowEdges = closedCurve ? rows : rows - 1;
      const colEdges = closedSection ? cols : cols - 1;
      for (let i = 0; i < rowEdges; i++) {
        for (let j = 0; j < colEdges; j++) addPolygon([index(i, j), index(i, j + 1), index(i + 1, j + 1), index(i + 1, j)], true);
      }
      if (options.capEnds && closedSection && !closedCurve) {
        const first: number[] = [];
        const last: number[] = [];
        for (let j = 0; j < cols; j++) {
          first.push(index(0, cols - 1 - j));
          last.push(index(rows - 1, j));
        }
        addPolygon(first, true);
        addPolygon(last, true);
      }
    }
  }
  return polygonGeometry(Float32Array.from(out), Int32Array.from(vertexPoint), Int32Array.from(primStart), Uint8Array.from(primClosed));
}
