// Beveling edges. Each chosen edge shared by exactly two faces is replaced by a strip
// of `divisions` quads following a round or flat profile. At a vertex touching a
// beveled edge every face corner is replaced: a corner between two beveled edges by a
// point inset into the face at the distance from both (a miter), a corner beside one
// beveled edge by a point slid along its other edge, a corner of no beveled edge by
// two points slid along its edges. Where the strips and corners round a vertex leave
// a hole, one polygon (a patch) closes it. The old point goes when nothing uses it.
// Point and vertex attributes of new points are mixed from the old ones (`mixTable`).
import { edgeLookup, geometryEdges } from "./edges.js";
import { gatherTable } from "./gatherRows.js";
import { positions, type Geometry } from "./geometry.js";
import { mixTable, rowMixBuilder } from "./mixRows.js";
import { polygonNormal } from "./polygonNormal.js";
import { removeElements } from "./removeElements.js";
import { withAttribute } from "./withAttribute.js";
import { createAttribute } from "./attribute.js";

export type BevelProfile = "round" | "flat";

export type BevelOptions = {
  /** One byte per edge of `geometryEdges(geometry)`, 1 for the edges to bevel. */
  readonly edges: Uint8Array;
  /** How far the faces move back from a beveled edge. */
  readonly distance: number;
  /** Quads across each strip, at least 1. */
  readonly divisions: number;
  readonly profile: BevelProfile;
};

type Vec = [number, number, number];
type Weights = Map<number, number>;

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec): Vec => {
  const l = norm(a);
  return l === 0 ? [0, 0, 0] : scale(a, 1 / l);
};

function mixWeights(parts: readonly [ReadonlyMap<number, number>, number][]): Weights {
  const out: Weights = new Map();
  for (const [weights, k] of parts) for (const [row, w] of weights) out.set(row, (out.get(row) ?? 0) + w * k);
  return out;
}

/** A half-edge of a face: the face and the vertex it starts at. */
type HalfEdge = { readonly prim: number; readonly vertex: number };

export function polyBevel(geometry: Geometry, options: BevelOptions): Geometry {
  const distance = Math.max(0, options.distance);
  const divisions = Math.max(1, Math.floor(options.divisions));
  if (distance === 0) return geometry;
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  const prims = geometry.primitives.count;
  const at = (point: number): Vec => [p[point * 3] as number, p[point * 3 + 1] as number, p[point * 3 + 2] as number];
  const isFace = (prim: number) => primClosed[prim] === 1 && (primStart[prim + 1] as number) - (primStart[prim] as number) >= 3;
  const nextVertex = (prim: number, v: number) => (v + 1 < (primStart[prim + 1] as number) ? v + 1 : (primStart[prim] as number));
  const prevVertex = (prim: number, v: number) => (v > (primStart[prim] as number) ? v - 1 : (primStart[prim + 1] as number) - 1);

  // Directed half-edges of the faces, and each face's normal.
  const halfEdges = new Map<string, HalfEdge>();
  const faceNormals: Vec[] = [];
  for (let prim = 0; prim < prims; prim++) {
    faceNormals.push(isFace(prim) ? (polygonNormal(p, vertexPoint, primStart[prim] as number, primStart[prim + 1] as number) as Vec) : [0, 0, 0]);
    if (!isFace(prim)) continue;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      halfEdges.set(`${vertexPoint[v]},${vertexPoint[nextVertex(prim, v)]}`, { prim, vertex: v });
    }
  }
  const half = (a: number, b: number) => halfEdges.get(`${a},${b}`);

  // Beveled edges: chosen, with one face on each side.
  const edges = geometryEdges(geometry);
  const lookup = edgeLookup(edges);
  const beveled = new Uint8Array(edges.length / 2);
  const bevelPoint = new Uint8Array(geometry.points.count);
  for (let e = 0; e < beveled.length; e++) {
    const a = edges[e * 2] as number;
    const b = edges[e * 2 + 1] as number;
    if (options.edges[e] !== 1 || half(a, b) === undefined || half(b, a) === undefined) continue;
    beveled[e] = 1;
    bevelPoint[a] = 1;
    bevelPoint[b] = 1;
  }
  if (!beveled.includes(1)) return geometry;
  const isBeveled = (a: number, b: number) => {
    const e = lookup(a, b);
    return e >= 0 && beveled[e] === 1;
  };

  // New points: old ones first (kept as they are), then made ones, each with its position.
  const pointMix = rowMixBuilder();
  const made: Vec[] = [];
  for (let point = 0; point < geometry.points.count; point++) {
    pointMix.add(new Map([[point, 1]]));
    made.push(at(point));
  }
  const newPoint = (weights: Weights, position: Vec): number => {
    made.push(position);
    return pointMix.add(weights);
  };

  /** The point slid from `v` along its edge to `w`, shared by the faces on both sides. */
  const slides = new Map<string, { point: number; t: number }>();
  const slide = (v: number, w: number): { point: number; t: number } => {
    const key = `${v}>${w}`;
    let found = slides.get(key);
    if (found === undefined) {
      const length = norm(sub(at(w), at(v)));
      const t = length === 0 ? 0 : Math.min(distance, length / 2) / length;
      const position = add(at(v), scale(sub(at(w), at(v)), t));
      found = { point: newPoint(new Map([[v, 1 - t], [w, t]]), position), t };
      slides.set(key, found);
    }
    return found;
  };

  /** Per face corner at a beveled point: its new points (and vertex weights), in winding order. */
  type Corner = { readonly points: number[]; readonly vertexWeights: Weights[] };
  const corners = new Map<number, Corner>();
  for (let prim = 0; prim < prims; prim++) {
    if (!isFace(prim)) continue;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      const point = vertexPoint[v] as number;
      if (bevelPoint[point] !== 1) continue;
      const before = prevVertex(prim, v);
      const after = nextVertex(prim, v);
      const u = vertexPoint[before] as number;
      const w = vertexPoint[after] as number;
      const inBeveled = isBeveled(u, point);
      const outBeveled = isBeveled(point, w);
      const corner: Corner = { points: [], vertexWeights: [] };
      const addSlide = (other: number, otherVertex: number) => {
        const s = slide(point, other);
        corner.points.push(s.point);
        corner.vertexWeights.push(new Map([[v, 1 - s.t], [otherVertex, s.t]]));
      };
      if (inBeveled && outBeveled) {
        // The miter: at the distance from both edges, inside the face.
        const toU = sub(at(u), at(point));
        const toW = sub(at(w), at(point));
        const lu = norm(toU);
        const lw = norm(toW);
        const sine = norm(cross(unit(toU), unit(toW)));
        let weights: Weights;
        let position: Vec;
        let vertexWeights: Weights;
        if (sine > 1e-6 && lu > 0 && lw > 0) {
          const alpha = distance / (sine * lu);
          const beta = distance / (sine * lw);
          weights = new Map([[point, 1 - alpha - beta], [u, alpha], [w, beta]]);
          position = add(at(point), add(scale(toU, alpha), scale(toW, beta)));
          vertexWeights = new Map([[v, 1 - alpha - beta], [before, alpha], [after, beta]]);
        } else {
          // A straight corner: straight into the face.
          weights = new Map([[point, 1]]);
          position = add(at(point), scale(unit(cross(faceNormals[prim] as Vec, toW)), distance));
          vertexWeights = new Map([[v, 1]]);
        }
        corner.points.push(newPoint(weights, position));
        corner.vertexWeights.push(vertexWeights);
      } else if (outBeveled) addSlide(u, before);
      else if (inBeveled) addSlide(w, after);
      else {
        addSlide(u, before);
        addSlide(w, after);
      }
      corners.set(v, corner);
    }
  }
  /** The single new point of the face corner at vertex `v` beside a beveled edge. */
  const cornerPoint = (v: number) => (corners.get(v) as Corner).points[0] as number;

  /**
   * Per beveled edge and end: the profile's points from the side of the face holding
   * a → b (its first) to the other face's side (its last).
   */
  const profiles = new Map<string, number[]>();
  const profile = (a: number, b: number, end: number): number[] => {
    const key = `${a},${b},${end}`;
    let found = profiles.get(key);
    if (found !== undefined) return found;
    const ab = half(a, b) as HalfEdge;
    const ba = half(b, a) as HalfEdge;
    // The corners at `end` in face A (holding a → b) and face B (holding b → a).
    const vertexA = end === a ? ab.vertex : nextVertex(ab.prim, ab.vertex);
    const vertexB = end === a ? nextVertex(ba.prim, ba.vertex) : ba.vertex;
    const first = cornerPoint(vertexA);
    const last = cornerPoint(vertexB);
    found = [first];
    const A = made[first] as Vec;
    const B = made[last] as Vec;
    const nA = faceNormals[ab.prim] as Vec;
    const nB = faceNormals[ba.prim] as Vec;
    const dn = sub(nA, nB);
    const dn2 = dot(dn, dn);
    const radius = dn2 < 1e-12 ? 0 : dot(sub(A, B), dn) / dn2;
    const centre = sub(A, scale(nA, radius));
    const round = options.profile === "round" && radius > 0;
    const wA = pointWeights(first);
    const wB = pointWeights(last);
    for (let k = 1; k < divisions; k++) {
      const t = k / divisions;
      let position: Vec;
      if (round) {
        const dA = sub(A, centre);
        const dB = sub(B, centre);
        const angle = Math.acos(Math.max(-1, Math.min(1, dot(unit(dA), unit(dB)))));
        const s = Math.sin(angle);
        const ka = s < 1e-9 ? 1 - t : Math.sin((1 - t) * angle) / s;
        const kb = s < 1e-9 ? t : Math.sin(t * angle) / s;
        position = add(centre, add(scale(dA, ka), scale(dB, kb)));
      } else position = add(scale(A, 1 - t), scale(B, t));
      found.push(newPoint(mixWeights([[wA, 1 - t], [wB, t]]), position));
    }
    found.push(last);
    profiles.set(key, found);
    return found;
  };
  const pointWeights = (point: number): Weights => pointMix.peek(point);

  // The output: faces in place (with corners replaced), then strips, then patches.
  const vertexMix = rowMixBuilder();
  const outVertexPoint: number[] = [];
  const starts: number[] = [0];
  const closed: number[] = [];
  const primSources: number[] = [];
  const emit = (points: readonly number[], weights: readonly Weights[], source: number, isClosed: boolean) => {
    // Without a point repeating the one before it (round the end too).
    const keep: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const previous = i === 0 ? (isClosed ? points[points.length - 1] : -1) : points[i - 1];
      if (points[i] !== previous || points.length === 1) keep.push(i);
    }
    if (keep.length < (isClosed ? 3 : 2)) return;
    for (const i of keep) {
      outVertexPoint.push(points[i] as number);
      vertexMix.add(weights[i] as Weights);
    }
    starts.push(outVertexPoint.length);
    closed.push(isClosed ? 1 : 0);
    primSources.push(source);
  };

  for (let prim = 0; prim < prims; prim++) {
    const points: number[] = [];
    const weights: Weights[] = [];
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      const corner = isFace(prim) ? corners.get(v) : undefined;
      if (corner === undefined) {
        points.push(vertexPoint[v] as number);
        weights.push(new Map([[v, 1]]));
      } else {
        points.push(...corner.points);
        weights.push(...corner.vertexWeights);
      }
    }
    emit(points, weights, prim, primClosed[prim] === 1);
  }

  // Strips: quads between the profiles at the edge's two ends.
  for (let e = 0; e < beveled.length; e++) {
    if (beveled[e] !== 1) continue;
    const a = edges[e * 2] as number;
    const b = edges[e * 2 + 1] as number;
    const ab = half(a, b) as HalfEdge;
    const atA = profile(a, b, a);
    const atB = profile(a, b, b);
    const nA = faceNormals[ab.prim] as Vec;
    const nB = faceNormals[(half(b, a) as HalfEdge).prim] as Vec;
    const outward = add(nA, nB);
    const cornerWeights = new Map([[ab.vertex, 1]]);
    for (let k = 0; k < divisions; k++) {
      let quad = [atA[k] as number, atB[k] as number, atB[k + 1] as number, atA[k + 1] as number];
      const n = cross(sub(made[quad[1]!] as Vec, made[quad[0]!] as Vec), sub(made[quad[3]!] as Vec, made[quad[0]!] as Vec));
      if (dot(n, outward) < 0) quad = [quad[0]!, quad[3]!, quad[2]!, quad[1]!];
      emit(quad, quad.map(() => cornerWeights), ab.prim, true);
    }
  }

  // Patches: round each beveled point, the corners' and strips' points; a hole of three or more closes.
  for (let point = 0; point < geometry.points.count; point++) {
    if (bevelPoint[point] !== 1) continue;
    const fan = fanAround(point);
    if (fan === undefined) continue;
    const ring: number[] = [];
    let normal: Vec = [0, 0, 0];
    for (const v of fan) {
      const prim = primOf(v);
      normal = add(normal, faceNormals[prim] as Vec);
      ring.push(...(corners.get(v) as Corner).points);
      const w = vertexPoint[nextVertex(prim, v)] as number;
      if (isBeveled(point, w)) {
        // From this face's side of the strip end to the next face's.
        const lo = Math.min(point, w);
        const hi = Math.max(point, w);
        const ends = profile(lo, hi, point);
        const ownFirst = lo === point;
        const inner = ends.slice(1, -1);
        ring.push(...(ownFirst ? inner : inner.reverse()));
      }
    }
    const cycle: number[] = [];
    for (const q of ring) if (cycle[cycle.length - 1] !== q) cycle.push(q);
    while (cycle.length > 1 && cycle[0] === cycle[cycle.length - 1]) cycle.pop();
    if (new Set(cycle).size < 3) continue;
    // The ring runs one way round the point; face the patch the way the faces do.
    let area: Vec = [0, 0, 0];
    for (let i = 0; i < cycle.length; i++) area = add(area, cross(made[cycle[i]!] as Vec, made[cycle[(i + 1) % cycle.length]!] as Vec));
    if (dot(area, normal) < 0) cycle.reverse();
    const source = primOf(fan[0] as number);
    emit(cycle, cycle.map(() => new Map([[fan[0] as number, 1]])), source, true);
  }

  function primOf(v: number): number {
    let lo = 0;
    let hi = prims - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((primStart[mid] as number) <= v) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** The face corners round `point` in order (each next across its corner's out-edge), or undefined if the fan is open. */
  function fanAround(point: number): number[] | undefined {
    let start = -1;
    for (const v of corners.keys()) {
      if (vertexPoint[v] === point) {
        start = v;
        break;
      }
    }
    if (start < 0) return undefined;
    const fan: number[] = [];
    let v = start;
    for (let guard = 0; guard < 1000; guard++) {
      fan.push(v);
      const prim = primOf(v);
      const w = vertexPoint[nextVertex(prim, v)] as number;
      const twin = half(w, point);
      if (twin === undefined) return undefined;
      v = nextVertex(twin.prim, twin.vertex);
      if (v === start) return fan;
    }
    return undefined;
  }

  const built: Geometry = {
    ...geometry,
    points: mixTable(geometry.points, pointMix.build()),
    vertices: mixTable(geometry.vertices, vertexMix.build()),
    primitives: gatherTable(geometry.primitives, Int32Array.from(primSources)),
    vertexPoint: Int32Array.from(outVertexPoint),
    primStart: Int32Array.from(starts),
    primClosed: Uint8Array.from(closed),
  };
  const positionsOut = new Float32Array(made.length * 3);
  made.forEach((position, i) => positionsOut.set(position, i * 3));
  const withPositions = withAttribute(built, "point", "P", { ...createAttribute("vector", 0), values: positionsOut });

  // Old points that only beveled corners used go.
  const used = new Uint8Array(made.length);
  for (const q of outVertexPoint) used[q] = 1;
  const usedBefore = new Uint8Array(made.length);
  for (let v = 0; v < vertexPoint.length; v++) usedBefore[vertexPoint[v] as number] = 1;
  const remove = Uint8Array.from(used, (u, i) => (u === 0 && (i >= geometry.points.count || usedBefore[i] === 1) ? 1 : 0));
  return removeElements(withPositions, { points: remove });
}
