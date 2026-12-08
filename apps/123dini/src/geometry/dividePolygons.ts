// Dividing polygons into convex pieces of at most a number of sides: ear clipping
// (`triangulatePolygon`), then neighbouring triangles joined across their shared edge
// while the piece stays convex and small enough (Hertel–Mehlhorn). Pieces take the
// place of their polygon, in order; their vertices copy the polygon's vertices (with
// their attributes and groups) and the pieces copy the polygon's primitive row.
import { gatherTable } from "./gatherRows.js";
import { positions, type Geometry } from "./geometry.js";
import { polygonNormal } from "./polygonNormal.js";
import { triangulatePolygon } from "./triangulate.js";

export type DivideOptions = {
  /** The most sides a piece may have, at least 3. */
  readonly maxEdges: number;
  /** One byte per primitive, non-zero for the polygons to divide; absent: all. */
  readonly primitives?: Uint8Array;
};

/**
 * A new geometry whose chosen closed polygons are convex with at most `maxEdges`
 * sides. A polygon that already is stays as it was; open polylines and polygons of
 * fewer than three corners are left alone. Nothing divided: the input itself.
 */
export function dividePolygons(geometry: Geometry, options: DivideOptions): Geometry {
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  const maxEdges = Math.max(3, Math.floor(options.maxEdges));
  const vertexSources: number[] = [];
  const primSources: number[] = [];
  const starts: number[] = [0];
  const closed: number[] = [];
  let changed = false;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const chosen = options.primitives === undefined || options.primitives[prim] !== 0;
    let pieces: number[][];
    if (!chosen || primClosed[prim] === 0 || end - start < 3) {
      pieces = [range(start, end)];
    } else {
      const normal = polygonNormal(p, vertexPoint, start, end);
      const whole = range(start, end);
      if (whole.length <= maxEdges && isConvex(p, vertexPoint, whole, normal)) pieces = [whole];
      else {
        pieces = convexPieces(p, vertexPoint, start, end, normal, maxEdges);
        changed = true;
      }
    }
    for (const piece of pieces) {
      for (const v of piece) vertexSources.push(v);
      starts.push(vertexSources.length);
      primSources.push(prim);
      closed.push(primClosed[prim] as number);
    }
  }
  if (!changed) return geometry;
  const sources = Int32Array.from(vertexSources);
  const newVertexPoint = new Int32Array(sources.length);
  for (let v = 0; v < sources.length; v++) newVertexPoint[v] = vertexPoint[sources[v] as number] as number;
  return {
    ...geometry,
    vertices: gatherTable(geometry.vertices, sources),
    primitives: gatherTable(geometry.primitives, Int32Array.from(primSources)),
    vertexPoint: newVertexPoint,
    primStart: Int32Array.from(starts),
    primClosed: Uint8Array.from(closed),
  };
}

function range(start: number, end: number): number[] {
  const out: number[] = [];
  for (let v = start; v < end; v++) out.push(v);
  return out;
}

/** Whether the piece (linear vertex numbers, in winding order) turns the same way as `normal` at every corner. */
function isConvex(p: Float32Array, vertexPoint: Int32Array, piece: readonly number[], normal: readonly number[]): boolean {
  const n = piece.length;
  for (let i = 0; i < n; i++) {
    const a = (vertexPoint[piece[(i + n - 1) % n] as number] as number) * 3;
    const b = (vertexPoint[piece[i] as number] as number) * 3;
    const c = (vertexPoint[piece[(i + 1) % n] as number] as number) * 3;
    const e1x = (p[b] as number) - (p[a] as number), e1y = (p[b + 1] as number) - (p[a + 1] as number), e1z = (p[b + 2] as number) - (p[a + 2] as number);
    const e2x = (p[c] as number) - (p[b] as number), e2y = (p[c + 1] as number) - (p[b + 1] as number), e2z = (p[c + 2] as number) - (p[b + 2] as number);
    const turn = (e1y * e2z - e1z * e2y) * (normal[0] as number) + (e1z * e2x - e1x * e2z) * (normal[1] as number) + (e1x * e2y - e1y * e2x) * (normal[2] as number);
    // A little slack: straight corners (collinear points) are allowed.
    const scale = Math.hypot(e1x, e1y, e1z) * Math.hypot(e2x, e2y, e2z);
    if (turn < -1e-9 * scale) return false;
  }
  return true;
}

/** The polygon's triangles, joined across shared edges while the result is convex with at most `maxEdges` sides. */
function convexPieces(
  p: Float32Array,
  vertexPoint: Int32Array,
  start: number,
  end: number,
  normal: readonly number[],
  maxEdges: number,
): number[][] {
  const flat: number[] = [];
  triangulatePolygon(p, vertexPoint, start, end, flat);
  const pieces: number[][] = [];
  for (let t = 0; t < flat.length; t += 3) pieces.push([flat[t] as number, flat[t + 1] as number, flat[t + 2] as number]);
  if (maxEdges === 3) return pieces;
  let joined = true;
  while (joined) {
    joined = false;
    for (let i = 0; i < pieces.length && !joined; i++) {
      for (let j = i + 1; j < pieces.length && !joined; j++) {
        const merged = join(pieces[i] as number[], pieces[j] as number[]);
        if (merged === undefined || merged.length > maxEdges || !isConvex(p, vertexPoint, merged, normal)) continue;
        pieces[i] = merged;
        pieces.splice(j, 1);
        joined = true;
      }
    }
  }
  return pieces;
}

/** Two pieces sharing an edge (a → b in one, b → a in the other) as one, or undefined when they share none. */
function join(first: readonly number[], second: readonly number[]): number[] | undefined {
  for (let i = 0; i < first.length; i++) {
    const a = first[i] as number;
    const b = first[(i + 1) % first.length] as number;
    for (let j = 0; j < second.length; j++) {
      if (second[j] !== b || second[(j + 1) % second.length] !== a) continue;
      // first up to a, then second after a round to before b, then b and the rest of first.
      const out: number[] = [];
      for (let k = 0; k <= i; k++) out.push(first[k] as number);
      for (let k = 2; k < second.length; k++) out.push(second[(j + k) % second.length] as number);
      for (let k = i + 1; k < first.length; k++) out.push(first[k] as number);
      return out;
    }
  }
  return undefined;
}
