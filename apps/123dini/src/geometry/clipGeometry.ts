// Clipping by a plane: polygons and polylines are cut where they cross it, and the
// part above (the side the direction points to), below, or both are kept. A point on
// the cut is shared by every primitive cutting the same edge; its attributes, and the
// cut vertices', are interpolated along the edge. A concave polygon crossing the plane
// several times falls into several pieces. Primitives not chosen are left whole.
import { blendTable } from "./blendRows.js";
import { gatherTable } from "./gatherRows.js";
import { positions, type Geometry } from "./geometry.js";
import { polygonNormal } from "./polygonNormal.js";
import { removeElements } from "./removeElements.js";
import type { Vector3 } from "./transformMatrix.js";
import { withGroup } from "./withAttribute.js";

export type ClipKeep = "above" | "below" | "both";

export type ClipOptions = {
  /** A point on the plane. */
  readonly origin: Vector3;
  /** The plane's normal, pointing to the "above" side; its length does not count. */
  readonly direction: Vector3;
  /** How far the plane is moved from the origin along the direction. */
  readonly distance: number;
  readonly keep: ClipKeep;
  /** One byte per primitive, non-zero for the ones clipped; absent: all. */
  readonly primitives?: Uint8Array;
  /** Primitive groups of the pieces above and below; empty: none. */
  readonly aboveGroup: string;
  readonly belowGroup: string;
};

/** A corner of a piece: a point, and the vertex blend it takes its vertex attributes from. */
type Corner = { readonly point: number; readonly va: number; readonly vb: number; readonly t: number };
/** A ring entry of a polygon being cut: a corner on one side (1 above, -1 below) or on the cut (0). */
type RingNode = Corner & { readonly side: 1 | -1 | 0 };

const ABOVE = 1;
const BELOW = -1;

/** The geometry clipped by the plane; a zero direction gives the input back. */
export function clipGeometry(geometry: Geometry, options: ClipOptions): Geometry {
  const [dx, dy, dz] = options.direction;
  const length = Math.hypot(dx, dy, dz);
  if (length === 0) return geometry;
  const n: Vector3 = [dx / length, dy / length, dz / length];
  const c: Vector3 = [
    options.origin[0] + n[0] * options.distance,
    options.origin[1] + n[1] * options.distance,
    options.origin[2] + n[2] * options.distance,
  ];
  const p = positions(geometry).values;
  const { vertexPoint, primStart, primClosed } = geometry;
  const pointCount = geometry.points.count;
  const height = new Float64Array(pointCount);
  for (let i = 0; i < pointCount; i++) {
    height[i] = ((p[i * 3] as number) - c[0]) * n[0] + ((p[i * 3 + 1] as number) - c[1]) * n[1] + ((p[i * 3 + 2] as number) - c[2]) * n[2];
  }
  const sideOf = (point: number): 1 | -1 => ((height[point] as number) > 0 ? ABOVE : BELOW);

  // Output points: every input point, then the cut points, each a blend of two.
  const pointA: number[] = [];
  const pointB: number[] = [];
  const pointT: number[] = [];
  for (let i = 0; i < pointCount; i++) {
    pointA.push(i);
    pointB.push(i);
    pointT.push(0);
  }
  const cutPoints = new Map<string, number>();
  /** The point where the edge from `a` to `b` meets the plane, made once per edge; an end itself when it lies there. */
  const cutPoint = (a: number, b: number): { point: number; t: number } => {
    const ha = height[a] as number;
    const t = ha / (ha - (height[b] as number));
    if (t <= 1e-6) return { point: a, t: 0 };
    if (t >= 1 - 1e-6) return { point: b, t: 1 };
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo},${hi}`;
    let point = cutPoints.get(key);
    if (point === undefined) {
      point = pointA.length;
      pointA.push(lo);
      pointB.push(hi);
      pointT.push(lo === a ? t : 1 - t);
      cutPoints.set(key, point);
    }
    return { point, t };
  };
  const pointPosition = (point: number): Vector3 => {
    const a = (pointA[point] as number) * 3;
    const b = (pointB[point] as number) * 3;
    const t = pointT[point] as number;
    return [
      (p[a] as number) + ((p[b] as number) - (p[a] as number)) * t,
      (p[a + 1] as number) + ((p[b + 1] as number) - (p[a + 1] as number)) * t,
      (p[a + 2] as number) + ((p[b + 2] as number) - (p[a + 2] as number)) * t,
    ];
  };

  // Output primitives: corners, closed flag, source primitive and side.
  const vertA: number[] = [];
  const vertB: number[] = [];
  const vertT: number[] = [];
  const newVertexPoint: number[] = [];
  const starts: number[] = [0];
  const closed: number[] = [];
  const primSources: number[] = [];
  const sides: number[] = [];
  const keeps = (side: number) => options.keep === "both" || (options.keep === "above" ? side === ABOVE : side === BELOW);
  const emit = (corners: readonly Corner[], prim: number, isClosed: boolean, side: number) => {
    for (const corner of corners) {
      newVertexPoint.push(corner.point);
      vertA.push(corner.va);
      vertB.push(corner.vb);
      vertT.push(corner.t);
    }
    starts.push(newVertexPoint.length);
    closed.push(isClosed ? 1 : 0);
    primSources.push(prim);
    sides.push(side);
  };

  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const isClosed = primClosed[prim] === 1;
    const whole: Corner[] = [];
    for (let v = start; v < end; v++) whole.push({ point: vertexPoint[v] as number, va: v, vb: v, t: 0 });
    const chosen = options.primitives === undefined || options.primitives[prim] !== 0;
    if (!chosen || end === start) {
      emit(whole, prim, isClosed, 0);
      continue;
    }
    if (isClosed && end - start >= 3) {
      const ring: RingNode[] = [];
      let crossings = 0;
      for (let v = start; v < end; v++) {
        const w = v + 1 < end ? v + 1 : start;
        const pv = vertexPoint[v] as number;
        const pw = vertexPoint[w] as number;
        ring.push({ point: pv, va: v, vb: v, t: 0, side: sideOf(pv) });
        if (sideOf(pv) !== sideOf(pw)) {
          const cut = cutPoint(pv, pw);
          ring.push({ point: cut.point, va: v, vb: w, t: cut.t, side: 0 });
          crossings++;
        }
      }
      if (crossings === 0) {
        const side = sideOf(vertexPoint[start] as number);
        if (keeps(side)) emit(whole, prim, true, side);
        continue;
      }
      const faceNormal = polygonNormal(p, vertexPoint, start, end);
      for (const side of [ABOVE, BELOW] as const) {
        if (!keeps(side)) continue;
        for (const piece of polygonPieces(ring, side, faceNormal, n, pointPosition)) emit(piece, prim, true, side);
      }
      continue;
    }
    // An open polyline (or a closed one of fewer than three corners): runs on each side.
    let run: Corner[] = [whole[0] as Corner];
    let side = sideOf(vertexPoint[start] as number);
    for (let v = start + 1; v < end; v++) {
      const pv = vertexPoint[v] as number;
      const here = sideOf(pv);
      if (here !== side) {
        const cut = cutPoint(vertexPoint[v - 1] as number, pv);
        const corner: Corner = { point: cut.point, va: v - 1, vb: v, t: cut.t };
        run.push(corner);
        emitRun(run, prim, side);
        run = [corner];
        side = here;
      }
      run.push(whole[v - start] as Corner);
    }
    emitRun(run, prim, side);
  }

  function emitRun(run: Corner[], prim: number, side: number): void {
    const corners = withoutRepeats(run, false);
    if (corners.length >= 2 && keeps(side)) emit(corners, prim, false, side);
  }

  // Points used before and by no output primitive now go, as do unused cut points.
  const usedBefore = new Uint8Array(pointCount);
  for (let v = 0; v < vertexPoint.length; v++) usedBefore[vertexPoint[v] as number] = 1;
  const usedNow = new Uint8Array(pointA.length);
  for (const point of newVertexPoint) usedNow[point] = 1;
  const unused = new Uint8Array(pointA.length);
  for (let i = 0; i < pointA.length; i++) unused[i] = usedNow[i] === 0 && (i >= pointCount || usedBefore[i] === 1) ? 1 : 0;

  let result: Geometry = {
    ...geometry,
    points: blendTable(geometry.points, Int32Array.from(pointA), Int32Array.from(pointB), Float32Array.from(pointT)),
    vertices: blendTable(geometry.vertices, Int32Array.from(vertA), Int32Array.from(vertB), Float32Array.from(vertT)),
    primitives: gatherTable(geometry.primitives, Int32Array.from(primSources)),
    vertexPoint: Int32Array.from(newVertexPoint),
    primStart: Int32Array.from(starts),
    primClosed: Uint8Array.from(closed),
  };
  for (const [side, name] of [[ABOVE, options.aboveGroup], [BELOW, options.belowGroup]] as const) {
    if (name.trim() === "" || !keeps(side)) continue;
    result = withGroup(result, "primitive", name.trim(), Uint8Array.from(sides, (s) => (s === side ? 1 : 0)));
  }
  return removeElements(result, { points: unused });
}

/**
 * The pieces of a cut polygon on one side. The cut points are paired along the cut
 * line (sorted, first with second, third with fourth), which for a simple polygon
 * gives the segments inside it; walking the ring on the side and jumping across each
 * segment where the ring leaves the side traces every piece.
 */
function polygonPieces(
  ring: readonly RingNode[],
  side: 1 | -1,
  faceNormal: readonly number[],
  n: Vector3,
  position: (point: number) => Vector3,
): Corner[][] {
  const size = ring.length;
  // Along the cut line: the plane's normal crossed with the face's.
  const lx = n[1] * (faceNormal[2] as number) - n[2] * (faceNormal[1] as number);
  const ly = n[2] * (faceNormal[0] as number) - n[0] * (faceNormal[2] as number);
  const lz = n[0] * (faceNormal[1] as number) - n[1] * (faceNormal[0] as number);
  const cuts: { index: number; s: number }[] = [];
  ring.forEach((node, index) => {
    if (node.side !== 0) return;
    const [x, y, z] = position(node.point);
    cuts.push({ index, s: x * lx + y * ly + z * lz });
  });
  cuts.sort((a, b) => a.s - b.s);
  const partner = new Int32Array(size).fill(-1);
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const a = (cuts[i] as { index: number }).index;
    const b = (cuts[i + 1] as { index: number }).index;
    partner[a] = b;
    partner[b] = a;
  }
  const fallback = () => {
    const corners = withoutRepeats(ring.filter((node) => node.side !== -side), true);
    return corners.length >= 3 ? [corners] : [];
  };
  if (cuts.length % 2 !== 0) return fallback();

  const pieces: Corner[][] = [];
  const visited = new Uint8Array(size);
  for (let first = 0; first < size; first++) {
    if ((ring[first] as RingNode).side !== side || visited[first] === 1) continue;
    const piece: Corner[] = [];
    let j = first;
    let steps = 0;
    do {
      const node = ring[j] as RingNode;
      piece.push(node);
      if (node.side === side) visited[j] = 1;
      const next = (j + 1) % size;
      if (node.side === 0 && (ring[next] as RingNode).side !== side) {
        // Leaving the side: across the cut to the partner, then on along the ring.
        const across = partner[j] as number;
        const after = (across + 1) % size;
        if (across < 0 || (ring[after] as RingNode).side !== side) return fallback();
        piece.push(ring[across] as RingNode);
        j = after;
      } else j = next;
      if (++steps > size * 2) return fallback();
    } while (j !== first);
    const corners = withoutRepeats(piece, true);
    if (corners.length >= 3) pieces.push(corners);
  }
  return pieces;
}

/** The corners without one that repeats the point before it (round the end too when closed). */
function withoutRepeats(corners: readonly Corner[], isClosed: boolean): Corner[] {
  const out: Corner[] = [];
  for (const corner of corners) {
    if (out.length > 0 && (out[out.length - 1] as Corner).point === corner.point) continue;
    out.push({ point: corner.point, va: corner.va, vb: corner.vb, t: corner.t });
  }
  while (isClosed && out.length > 1 && (out[0] as Corner).point === (out[out.length - 1] as Corner).point) out.pop();
  return out;
}
