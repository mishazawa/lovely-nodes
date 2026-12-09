// PolyExtrude's work: chosen closed polygons are pushed out along their normals
// (as connected pieces or one by one), insetting and twisting their front, with
// side walls in divisions; chosen open polylines are pushed out into ribbons.
//
// The output: every primitive of the input in its place (an extruded face is now
// its front, wired to new points; an extruded polyline its moved copy), then the
// side walls, then the backs. Front points copy the point they came from (its
// attributes and groups); side walls copy their face's primitive row and the
// vertex rows of the corners they start from. Points the input used and the output
// no longer does are removed.
import { createAttribute } from "./attribute.js";
import { gatherTable } from "./gatherRows.js";
import { positions, type Geometry } from "./geometry.js";
import { halfEdgeIndex } from "./halfEdges.js";
import { polygonNormal } from "./polygonNormal.js";
import { removeElements } from "./removeElements.js";
import { withAttribute, withGroup } from "./withAttribute.js";

export type ExtrudeOptions = {
  /** One byte per primitive, non-zero for the ones to extrude; absent: all. */
  readonly primitives?: Uint8Array;
  /** Faces sharing an edge move as one piece (`true`), or each face on its own. */
  readonly connected: boolean;
  readonly distance: number;
  /** How far the front's outline moves inward, along the face. */
  readonly inset: number;
  /** Degrees the front turns about its piece's normal. */
  readonly twist: number;
  /** Rings of side walls, at least 1. */
  readonly divisions: number;
  readonly outputFront: boolean;
  readonly outputBack: boolean;
  readonly outputSide: boolean;
  /** Primitive group names for the front, sides and back, made when that part is output; empty for none. */
  readonly frontGroup: string;
  readonly sideGroup: string;
  readonly backGroup: string;
};

type Vec = [number, number, number];

/** A primitive being built: where its row and each vertex row are copied from. */
type Built = { readonly source: number; readonly closed: boolean; readonly points: number[]; readonly vertexSources: number[]; readonly role: "keep" | "front" | "side" | "back" };

export function polyExtrude(geometry: Geometry, options: ExtrudeOptions): Geometry {
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  const prims = geometry.primitives.count;
  const divisions = Math.max(1, Math.floor(options.divisions));
  const chosen = (prim: number) => options.primitives === undefined || options.primitives[prim] !== 0;
  const isFace = (prim: number) => chosen(prim) && primClosed[prim] === 1 && (primStart[prim + 1] as number) - (primStart[prim] as number) >= 3;
  const isLine = (prim: number) => chosen(prim) && primClosed[prim] === 0 && (primStart[prim + 1] as number) - (primStart[prim] as number) >= 2;

  const point = (i: number): Vec => [p[i * 3] as number, p[i * 3 + 1] as number, p[i * 3 + 2] as number];
  // New points: the point each copies, and its position.
  const newSources: number[] = [];
  const newPositions: number[] = [];
  const addPoint = (source: number, at: Vec): number => {
    newSources.push(source);
    newPositions.push(at[0], at[1], at[2]);
    return geometry.points.count + newSources.length - 1;
  };

  const faceNormal: Vec[] = [];
  for (let prim = 0; prim < prims; prim++) faceNormal.push(isFace(prim) ? polygonNormal(p, vertexPoint, primStart[prim] as number, primStart[prim + 1] as number) : [0, 0, 0]);

  // Pieces: faces joined across shared edges (connected), or one per face.
  const parent = new Int32Array(prims);
  for (let i = 0; i < prims; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i] as number] as number;
      i = parent[i] as number;
    }
    return i;
  };
  const index = halfEdgeIndex(geometry);
  const vertexPrim = index.vertexPrimitive;
  if (options.connected) {
    for (let h = 0; h < geometry.vertices.count; h++) {
      if (index.starts[h] === 0 || !isFace(vertexPrim[h] as number)) continue;
      for (let o = index.nextEquivalent[h] as number; o !== h && o >= 0; o = index.nextEquivalent[o] as number) {
        if (!isFace(vertexPrim[o] as number)) continue;
        const a = find(vertexPrim[h] as number);
        const b = find(vertexPrim[o] as number);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  }

  // Per piece: its normal (area-weighted) and centre (mean of its corners), and per point of it the summed face normals.
  type Piece = { normal: Vec; centre: Vec; corners: number; pointNormals: Map<number, Vec>; inward: Map<number, Vec[]> };
  const pieces = new Map<number, Piece>();
  for (let prim = 0; prim < prims; prim++) {
    if (!isFace(prim)) continue;
    const root = find(prim);
    let piece = pieces.get(root);
    if (piece === undefined) {
      piece = { normal: [0, 0, 0], centre: [0, 0, 0], corners: 0, pointNormals: new Map(), inward: new Map() };
      pieces.set(root, piece);
    }
    const n = faceNormal[prim] as Vec;
    const area = polygonArea(p, vertexPoint, primStart[prim] as number, primStart[prim + 1] as number);
    for (let k = 0; k < 3; k++) piece.normal[k] = (piece.normal[k] as number) + (n[k] as number) * area;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      const pt = vertexPoint[v] as number;
      const at = point(pt);
      for (let k = 0; k < 3; k++) piece.centre[k] = (piece.centre[k] as number) + (at[k] as number);
      piece.corners++;
      const sum = piece.pointNormals.get(pt) ?? [0, 0, 0];
      for (let k = 0; k < 3; k++) sum[k] = (sum[k] as number) + (n[k] as number);
      piece.pointNormals.set(pt, sum);
    }
  }
  for (const piece of pieces.values()) {
    unit(piece.normal);
    for (let k = 0; k < 3; k++) piece.centre[k] = (piece.centre[k] as number) / piece.corners;
    for (const sum of piece.pointNormals.values()) unit(sum);
  }

  // Boundary half-edges of each piece: no other face of the piece joins the same two points.
  const boundary: number[] = [];
  for (let h = 0; h < geometry.vertices.count; h++) {
    const prim = vertexPrim[h] as number;
    if (!isFace(prim) || index.starts[h] === 0) continue;
    let inner = false;
    for (let o = index.nextEquivalent[h] as number; o !== h && o >= 0; o = index.nextEquivalent[o] as number) {
      if (isFace(vertexPrim[o] as number) && find(vertexPrim[o] as number) === find(prim) && vertexPrim[o] !== prim) inner = true;
    }
    if (inner) continue;
    boundary.push(h);
    // The edge's inward direction in its face: the face normal crossed with the edge.
    const a = vertexPoint[h] as number;
    const b = vertexPoint[nextInFace(geometry, prim, h)] as number;
    const edge = sub(point(b), point(a));
    const inward = unit(cross(faceNormal[prim] as Vec, edge));
    const piece = pieces.get(find(prim)) as Piece;
    for (const end of [a, b]) {
      const list = piece.inward.get(end) ?? [];
      list.push(inward);
      piece.inward.set(end, list);
    }
  }

  // Front points, one per point of each piece; then the rings between.
  const twist = (options.twist * Math.PI) / 180;
  const fronts = new Map<number, Map<number, number>>();
  const frontPositions = new Map<string, Vec>();
  for (const [root, piece] of pieces) {
    const map = new Map<number, number>();
    for (const [pt, n] of piece.pointNormals) {
      let at = point(pt);
      const inward = piece.inward.get(pt);
      if (inward !== undefined && options.inset !== 0) at = add(at, scale(miter(inward), options.inset));
      if (twist !== 0) at = rotateAbout(at, piece.centre, piece.normal, twist);
      at = add(at, scale(options.connected ? n : piece.normal, options.distance));
      map.set(pt, addPoint(pt, at));
      frontPositions.set(`${root}:${pt}`, at);
    }
    fronts.set(root, map);
  }
  const ringPoint = new Map<string, number>();
  const ring = (root: number, pt: number, k: number): number => {
    if (k === 0) return pt;
    if (k === divisions) return (fronts.get(root) as Map<number, number>).get(pt) as number;
    const key = `${root}:${pt}:${k}`;
    let made = ringPoint.get(key);
    if (made === undefined) {
      const t = k / divisions;
      made = addPoint(pt, lerp(point(pt), frontPositions.get(`${root}:${pt}`) as Vec, t));
      ringPoint.set(key, made);
    }
    return made;
  };

  // Lines: each point moves along its N, else up.
  const pointN = geometry.points.attributes.get("N");
  const lineDirection = (pt: number): Vec =>
    pointN !== undefined && pointN.type === "vector"
      ? unit([pointN.values[pt * 3] as number, pointN.values[pt * 3 + 1] as number, pointN.values[pt * 3 + 2] as number])
      : [0, 1, 0];
  const lineRing = new Map<string, number>();
  const lineRingPoint = (prim: number, pt: number, k: number): number => {
    if (k === 0) return pt;
    const key = `${prim}:${pt}:${k}`;
    let made = lineRing.get(key);
    if (made === undefined) {
      made = addPoint(pt, add(point(pt), scale(lineDirection(pt), (options.distance * k) / divisions)));
      lineRing.set(key, made);
    }
    return made;
  };

  const kept: Built[] = [];
  const sides: Built[] = [];
  const backs: Built[] = [];
  for (let prim = 0; prim < prims; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const vertices = range(start, end);
    const original = vertices.map((v) => vertexPoint[v] as number);
    if (isFace(prim)) {
      const front = fronts.get(find(prim)) as Map<number, number>;
      if (options.outputFront) kept.push({ source: prim, closed: true, points: original.map((pt) => front.get(pt) as number), vertexSources: vertices, role: "front" });
      if (options.outputBack) backs.push({ source: prim, closed: true, points: [...original].reverse(), vertexSources: [...vertices].reverse(), role: "back" });
    } else if (isLine(prim)) {
      if (options.outputFront) kept.push({ source: prim, closed: false, points: original.map((pt) => lineRingPoint(prim, pt, divisions)), vertexSources: vertices, role: "front" });
      if (options.outputBack) backs.push({ source: prim, closed: false, points: original, vertexSources: vertices, role: "back" });
      if (options.outputSide) {
        for (let i = 0; i + 1 < original.length; i++) {
          for (let k = 0; k < divisions; k++) {
            const a = original[i] as number;
            const b = original[i + 1] as number;
            sides.push({
              source: prim,
              closed: true,
              points: [lineRingPoint(prim, a, k), lineRingPoint(prim, b, k), lineRingPoint(prim, b, k + 1), lineRingPoint(prim, a, k + 1)],
              vertexSources: [vertices[i] as number, vertices[i + 1] as number, vertices[i + 1] as number, vertices[i] as number],
              role: "side",
            });
          }
        }
      }
    } else {
      kept.push({ source: prim, closed: primClosed[prim] === 1, points: original, vertexSources: vertices, role: "keep" });
    }
  }
  if (options.outputSide) {
    for (const h of boundary) {
      const prim = vertexPrim[h] as number;
      const root = find(prim);
      const next = nextInFace(geometry, prim, h);
      const a = vertexPoint[h] as number;
      const b = vertexPoint[next] as number;
      for (let k = 0; k < divisions; k++) {
        sides.push({ source: prim, closed: true, points: [ring(root, a, k), ring(root, b, k), ring(root, b, k + 1), ring(root, a, k + 1)], vertexSources: [h, next, next, h], role: "side" });
      }
    }
  }

  return assemble(geometry, [...kept, ...sides, ...backs], newSources, newPositions, options);
}

function assemble(geometry: Geometry, built: readonly Built[], newSources: readonly number[], newPositions: readonly number[], options: ExtrudeOptions): Geometry {
  const pointCount = geometry.points.count;
  const pointSources = new Int32Array(pointCount + newSources.length);
  for (let i = 0; i < pointCount; i++) pointSources[i] = i;
  newSources.forEach((source, i) => (pointSources[pointCount + i] = source));
  const moved = new Float32Array(pointSources.length * 3);
  moved.set(positions(geometry).values);
  moved.set(newPositions, pointCount * 3);

  let vertexCount = 0;
  for (const prim of built) vertexCount += prim.points.length;
  const vertexPoint = new Int32Array(vertexCount);
  const vertexSources = new Int32Array(vertexCount);
  const primStart = new Int32Array(built.length + 1);
  const primSources = new Int32Array(built.length);
  const primClosed = new Uint8Array(built.length);
  const roles = { front: new Uint8Array(built.length), side: new Uint8Array(built.length), back: new Uint8Array(built.length) };
  let v = 0;
  built.forEach((prim, i) => {
    for (let k = 0; k < prim.points.length; k++) {
      vertexPoint[v] = prim.points[k] as number;
      vertexSources[v] = prim.vertexSources[k] as number;
      v++;
    }
    primStart[i + 1] = v;
    primSources[i] = prim.source;
    primClosed[i] = prim.closed ? 1 : 0;
    if (prim.role !== "keep") roles[prim.role][i] = 1;
  });

  let result: Geometry = {
    points: gatherTable(geometry.points, pointSources),
    vertices: gatherTable(geometry.vertices, vertexSources),
    primitives: gatherTable(geometry.primitives, primSources),
    detail: geometry.detail,
    vertexPoint,
    primStart,
    primClosed,
    // The input's points keep their numbers; new ones come after them.
    edgeGroups: geometry.edgeGroups,
  };
  result = withAttribute(result, "point", "P", { ...createAttribute("vector", 0), values: moved });
  // A group for each part that is output and named.
  const groups = [
    ["front", options.frontGroup, options.outputFront],
    ["side", options.sideGroup, options.outputSide],
    ["back", options.backGroup, options.outputBack],
  ] as const;
  for (const [role, name, output] of groups) {
    if (output && name.trim() !== "") result = withGroup(result, "primitive", name.trim(), roles[role]);
  }

  // Points the input used and the output does not (inside an extruded piece) go.
  const usedBefore = new Uint8Array(pointCount);
  for (let i = 0; i < geometry.vertexPoint.length; i++) usedBefore[geometry.vertexPoint[i] as number] = 1;
  const usedAfter = new Uint8Array(pointSources.length);
  for (let i = 0; i < vertexPoint.length; i++) usedAfter[vertexPoint[i] as number] = 1;
  const remove = new Uint8Array(pointSources.length);
  let any = false;
  for (let i = 0; i < pointCount; i++) {
    if (usedBefore[i] === 1 && usedAfter[i] === 0) {
      remove[i] = 1;
      any = true;
    }
  }
  return any ? removeElements(result, { points: remove }) : result;
}

function nextInFace(geometry: Geometry, prim: number, v: number): number {
  return v + 1 < (geometry.primStart[prim + 1] as number) ? v + 1 : (geometry.primStart[prim] as number);
}

function range(start: number, end: number): number[] {
  const out: number[] = [];
  for (let v = start; v < end; v++) out.push(v);
  return out;
}

function polygonArea(p: Float32Array, vertexPoint: Int32Array, start: number, end: number): number {
  let x = 0, y = 0, z = 0;
  for (let v = start; v < end; v++) {
    const a = (vertexPoint[v] as number) * 3;
    const b = (vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
    x += ((p[a + 1] as number) - (p[b + 1] as number)) * ((p[a + 2] as number) + (p[b + 2] as number));
    y += ((p[a + 2] as number) - (p[b + 2] as number)) * ((p[a] as number) + (p[b] as number));
    z += ((p[a] as number) - (p[b] as number)) * ((p[a + 1] as number) + (p[b + 1] as number));
  }
  return Math.hypot(x, y, z) / 2;
}

/** The offset that moves both edges meeting at a corner inward by 1: the miter of their inward directions. */
function miter(inward: readonly Vec[]): Vec {
  if (inward.length === 1) return inward[0] as Vec;
  const a = inward[0] as Vec;
  const b = inward[1] as Vec;
  const d = 1 + dot(a, b);
  if (d < 1e-6) return a;
  return scale(add(a, b), 1 / d);
}

/** `at` turned by `angle` radians about the line through `centre` along unit `axis` (right-handed). */
function rotateAbout(at: Vec, centre: Vec, axis: Vec, angle: number): Vec {
  const r = sub(at, centre);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = cross(axis, r);
  const along = dot(axis, r) * (1 - c);
  return add(centre, [r[0] * c + k[0] * s + axis[0] * along, r[1] * c + k[1] * s + axis[1] * along, r[2] * c + k[2] * s + axis[2] * along]);
}

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Makes `a` unit length in place (a zero vector stays zero) and gives it back. */
function unit(a: Vec): Vec {
  const length = Math.hypot(a[0], a[1], a[2]);
  if (length > 0) {
    a[0] /= length;
    a[1] /= length;
    a[2] /= length;
  }
  return a;
}
