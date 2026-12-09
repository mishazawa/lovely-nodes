// Fusing points: points within a distance of each other (chains of them too) become
// one, at their average position; vertices are wired to it. Then repeated vertices
// (the same point twice in a row in a primitive) go, primitives left with too few
// corners go if asked, and the points fused away are removed. The kept point of a
// cluster is its lowest-numbered one, with its attributes and groups.
import { createAttribute } from "./attribute.js";
import { positions, type Geometry } from "./geometry.js";
import { nearestPointsInGrid, pointGrid } from "./pointGrid.js";
import { remapEdgeGroups } from "./edges.js";
import { removeElements } from "./removeElements.js";
import { withAttribute } from "./withAttribute.js";

export type FuseOptions = {
  /** Points this close or closer are fused. */
  readonly distance: number;
  /** One byte per point, non-zero for the points that may fuse; absent: all. */
  readonly points?: Uint8Array;
  /** Remove closed polygons left with fewer than 3 corners and polylines with fewer than 2. */
  readonly removeDegenerate: boolean;
};

export type FuseResult = { readonly geometry: Geometry; readonly fused: number };

/** The geometry with near points fused, and how many points were fused away. */
export function fusePoints(geometry: Geometry, options: FuseOptions): FuseResult {
  const p = positions(geometry).values;
  const count = geometry.points.count;
  // Union-find; a root is always the lowest point of its set.
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root] as number;
    while (parent[i] !== root) {
      const next = parent[i] as number;
      parent[i] = root;
      i = next;
    }
    return root;
  };
  if (options.distance >= 0 && count > 1) {
    const grid = pointGrid(p);
    for (let i = 0; i < count; i++) {
      if (options.points !== undefined && options.points[i] === 0) continue;
      const near = nearestPointsInGrid(grid, {
        x: p[i * 3] as number,
        y: p[i * 3 + 1] as number,
        z: p[i * 3 + 2] as number,
        maxDistance: options.distance,
        maxPoints: Infinity,
        ...(options.points === undefined ? {} : { accept: options.points }),
      });
      for (const j of near) {
        const a = find(i);
        const b = find(j);
        if (a < b) parent[b] = a;
        else if (b < a) parent[a] = b;
      }
    }
  }

  const root = new Int32Array(count);
  let fused = 0;
  for (let i = 0; i < count; i++) {
    root[i] = find(i);
    if (root[i] !== i) fused++;
  }
  if (fused === 0) return { geometry, fused: 0 };

  // The kept points move to the average of their set.
  const sum = new Float64Array(count * 3);
  const members = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const r = root[i] as number;
    for (let k = 0; k < 3; k++) sum[r * 3 + k] = (sum[r * 3 + k] as number) + (p[i * 3 + k] as number);
    members[r] = (members[r] as number) + 1;
  }
  const moved = Float32Array.from(p);
  for (let r = 0; r < count; r++) {
    if (root[r] !== r || members[r] === 1) continue;
    for (let k = 0; k < 3; k++) moved[r * 3 + k] = (sum[r * 3 + k] as number) / (members[r] as number);
  }
  const vertexPoint = new Int32Array(geometry.vertexPoint.length);
  for (let v = 0; v < vertexPoint.length; v++) vertexPoint[v] = root[geometry.vertexPoint[v] as number] as number;
  const rewired = withAttribute({ ...geometry, vertexPoint, edgeGroups: remapEdgeGroups(geometry.edgeGroups, root) }, "point", "P", { ...createAttribute("vector", 0), values: moved });

  // Repeated vertices: the same point as the one before (round the end, for a closed polygon).
  const { primStart, primClosed } = geometry;
  const removeVertex = new Uint8Array(vertexPoint.length);
  const removePrim = new Uint8Array(geometry.primitives.count);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    let kept = 0;
    let last = -1;
    let first = -1;
    for (let v = start; v < end; v++) {
      const point = vertexPoint[v] as number;
      if (point === last) {
        removeVertex[v] = 1;
        continue;
      }
      if (first < 0) first = point;
      last = point;
      kept++;
    }
    // A closed polygon whose last kept corner is its first again.
    if (primClosed[prim] === 1 && kept > 1 && last === first) {
      for (let v = end - 1; v >= start; v--) {
        if (removeVertex[v] === 0) {
          removeVertex[v] = 1;
          break;
        }
      }
      kept--;
    }
    if (options.removeDegenerate && kept < (primClosed[prim] === 1 ? 3 : 2)) removePrim[prim] = 1;
  }
  const removePoint = new Uint8Array(count);
  for (let i = 0; i < count; i++) if (root[i] !== i) removePoint[i] = 1;
  return { geometry: removeElements(rewired, { points: removePoint, vertices: removeVertex, primitives: removePrim }), fused };
}
