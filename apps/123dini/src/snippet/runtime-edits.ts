// The queue of edits a run makes to its own geometry, and the run-time helpers
// that fill it: adding points, primitives and vertices, setting attributes and
// group membership of any element, removing elements. Nothing changes while the
// elements run; run-edits.ts applies the queue after the last one (see there and
// ADR 0005 for the order and what wins).
//
// Only the run's own geometry (handle 0, `geoself()`) can change: any other
// handle queues nothing and gives -1. Element numbers count the elements the run
// started with plus those queued so far, so an element can use a point it has
// just added. Numbers a call checks when it queues (an added primitive's points,
// a copied point) must exist by then; numbers of sets and removals are checked
// when the queue is applied, against the geometry after the adds.
import type { ElementClass, Geometry, GroupClass } from "../geometry/index.js";
import { MAX_ARRAY_LENGTH, runLimit } from "./runtime-limits.js";

/** `set*attrib`: one value for one element. `vertex` is the vertex within primitive `element`, or -1. */
export type AttributeSet = {
  readonly elementClass: ElementClass;
  readonly name: string;
  readonly element: number;
  readonly vertex: number;
  readonly value: number | readonly number[] | string;
  /** The value's type name (`"int"`, `"vector"`, …, `"string"`): the type of an attribute it creates. */
  readonly tag: string;
  readonly mode: string;
};

/** `set*group`: membership of one element. `vertex` as in AttributeSet. */
export type GroupSet = {
  readonly groupClass: GroupClass;
  readonly name: string;
  readonly element: number;
  readonly vertex: number;
  readonly value: number;
  readonly mode: string;
};

/** What a run has asked to change in its geometry so far. */
export type GeometryEdits = {
  /** Elements of the geometry before the run: the first added one gets this number. */
  readonly pointCount: number;
  readonly primCount: number;
  readonly vertexCount: number;
  /** The primStart of the geometry before the run (shared, never written). */
  readonly primStart: Int32Array;
  /** `xyz` per added point, in the order they were added. */
  readonly addedPoints: number[];
  /** Per added point, the point it copies, or -1. */
  readonly pointSources: number[];
  /** Per added primitive, its type: `"poly"` (a closed polygon) or `"polyline"` (open, ADR 0014). */
  readonly addedPrims: string[];
  /** Per added vertex, its primitive and its point, in the order they were added. */
  readonly vertexPrims: number[];
  readonly vertexPoints: number[];
  /** Added vertices per primitive, to give an added vertex its number. */
  readonly addedVertexCounts: Map<number, number>;
  readonly attributeSets: AttributeSet[];
  readonly groupSets: GroupSet[];
  /** Point → whether primitives it leaves degenerate go too (`and_prims`). */
  readonly removedPoints: Map<number, boolean>;
  /** Primitive → whether its points go too when nothing else uses them (`andpoints`). */
  readonly removedPrims: Map<number, boolean>;
  /** Linear vertex numbers. */
  readonly removedVertices: Set<number>;
};

export function geometryEdits(geometry: Geometry | undefined): GeometryEdits {
  return {
    pointCount: geometry === undefined ? 0 : geometry.points.count,
    primCount: geometry === undefined ? 0 : geometry.primitives.count,
    vertexCount: geometry === undefined ? 0 : geometry.vertices.count,
    primStart: geometry === undefined ? new Int32Array(1) : geometry.primStart,
    addedPoints: [],
    pointSources: [],
    addedPrims: [],
    vertexPrims: [],
    vertexPoints: [],
    addedVertexCounts: new Map(),
    attributeSets: [],
    groupSets: [],
    removedPoints: new Map(),
    removedPrims: new Map(),
    removedVertices: new Set(),
  };
}

/** Whether anything is queued. */
export function hasEdits(edits: GeometryEdits): boolean {
  return (
    edits.addedPoints.length > 0 ||
    edits.addedPrims.length > 0 ||
    edits.vertexPrims.length > 0 ||
    edits.attributeSets.length > 0 ||
    edits.groupSets.length > 0 ||
    edits.removedPoints.size > 0 ||
    edits.removedPrims.size > 0 ||
    edits.removedVertices.size > 0
  );
}

/** Points there will be once the queued points are added. */
export function queuedPointCount(edits: GeometryEdits): number {
  return edits.pointCount + edits.pointSources.length;
}

/** Primitives there will be once the queued primitives are added. */
export function queuedPrimCount(edits: GeometryEdits): number {
  return edits.primCount + edits.addedPrims.length;
}

/** Vertices there will be once the queued vertices are added. */
export function queuedVertexCount(edits: GeometryEdits): number {
  return edits.vertexCount + edits.vertexPrims.length;
}

function isIndex(n: number, count: number): boolean {
  return Number.isInteger(n) && n >= 0 && n < count;
}

function grow(what: string, count: number): void {
  if (count >= MAX_ARRAY_LENGTH) runLimit(`the geometry would grow past ${MAX_ARRAY_LENGTH} ${what}`);
}

/**
 * `addpoint(geohandle, pos)`: queues a new point and gives the number it will
 * have. Any `geohandle` but 0 (`geoself()`) adds nothing and gives -1.
 */
export function addpoint(edits: GeometryEdits, geohandle: number, position: readonly number[]): number {
  if (geohandle !== 0) return -1;
  const number = queuedPointCount(edits);
  grow("points", number);
  edits.addedPoints.push(position[0] as number, position[1] as number, position[2] as number);
  edits.pointSources.push(-1);
  return number;
}

/**
 * `addpoint(geohandle, ptnum)`: queues a copy of point `ptnum` (an existing or an
 * already queued point): its attributes and groups as they are after the run's
 * `@` writes. A point that does not exist yet adds nothing and gives -1.
 * // houdini-check: the copy takes the values after the `@` writes, not the input's.
 */
export function addpointcopy(edits: GeometryEdits, geohandle: number, source: number): number {
  if (geohandle !== 0) return -1;
  const number = queuedPointCount(edits);
  if (!isIndex(source, number)) return -1;
  grow("points", number);
  edits.addedPoints.push(0, 0, 0);
  edits.pointSources.push(source);
  return number;
}

/**
 * `addprim(geohandle, type [, points])`: queues a primitive and gives its number.
 * `"poly"` makes a closed polygon, `"polyline"` an open one (ADR 0014); any other type, or a point that
 * does not exist yet, adds nothing and gives -1. With points, one vertex per
 * point, in order.
 * // houdini-check: a bad point refuses the whole primitive.
 */
export function addprim(edits: GeometryEdits, geohandle: number, type: string, points: readonly number[]): number {
  if (geohandle !== 0 || (type !== "poly" && type !== "polyline")) return -1;
  const pointCount = queuedPointCount(edits);
  for (const point of points) if (!isIndex(point, pointCount)) return -1;
  const prim = queuedPrimCount(edits);
  grow("primitives", prim);
  grow("vertices", queuedVertexCount(edits) + points.length);
  edits.addedPrims.push(type);
  for (const point of points) queueVertex(edits, prim, point);
  return prim;
}

/**
 * `addvertex(geohandle, primnum, ptnum)`: queues a vertex at the end of primitive
 * `primnum` wired to point `ptnum`, and gives its linear number as it will be
 * once everything queued so far is added (a vertex later added to an earlier
 * primitive shifts it). A primitive or point that does not exist gives -1.
 * // houdini-check: Houdini numbers vertices in creation order; ours stay contiguous per primitive.
 */
export function addvertex(edits: GeometryEdits, geohandle: number, prim: number, point: number): number {
  if (geohandle !== 0) return -1;
  const prims = queuedPrimCount(edits);
  if (!isIndex(prim, prims) || !isIndex(point, queuedPointCount(edits))) return -1;
  grow("vertices", queuedVertexCount(edits));
  queueVertex(edits, prim, point);
  if (prim === prims - 1) return queuedVertexCount(edits) - 1;
  // Old vertices up to the end of `prim`, plus added ones of primitives up to `prim`.
  let number = prim < edits.primCount ? oldPrimEnd(edits, prim) : edits.vertexCount;
  for (const [p, count] of edits.addedVertexCounts) if (p <= prim) number += count;
  return number - 1;
}

/** Vertices of the old primitives 0 … prim. */
function oldPrimEnd(edits: GeometryEdits, prim: number): number {
  return edits.primStart[prim + 1] ?? edits.vertexCount;
}

function queueVertex(edits: GeometryEdits, prim: number, point: number): void {
  edits.vertexPrims.push(prim);
  edits.vertexPoints.push(point);
  edits.addedVertexCounts.set(prim, (edits.addedVertexCounts.get(prim) ?? 0) + 1);
}

/**
 * `removepoint(geohandle, ptnum [, and_prims])`: queues the point's removal and
 * gives `ptnum`. Its vertices go with it; with `and_prims` (the default)
 * primitives it leaves with fewer than 3 vertices go too.
 * // houdini-check: "degenerate" as fewer than 3 vertices; the return value.
 */
export function removepoint(edits: GeometryEdits, geohandle: number, point: number, andPrims: number): number {
  if (geohandle !== 0 || !isIndex(point, queuedPointCount(edits))) return -1;
  edits.removedPoints.set(point, (edits.removedPoints.get(point) ?? false) || andPrims !== 0);
  return point;
}

/**
 * `removeprim(geohandle, primnum, andpoints)`: queues the primitive's removal and
 * gives `primnum`. Its vertices go with it; with `andpoints` its points that no
 * remaining vertex uses go too.
 */
export function removeprim(edits: GeometryEdits, geohandle: number, prim: number, andPoints: number): number {
  if (geohandle !== 0 || !isIndex(prim, queuedPrimCount(edits))) return -1;
  edits.removedPrims.set(prim, (edits.removedPrims.get(prim) ?? false) || andPoints !== 0);
  return prim;
}

/**
 * `removevertex(geohandle, linearvtx)`: queues the vertex's removal and gives its
 * number. Its primitive stays, even with fewer than 3 vertices.
 * // houdini-check: the primitive is kept.
 */
export function removevertex(edits: GeometryEdits, geohandle: number, vertex: number): number {
  if (geohandle !== 0 || !isIndex(vertex, queuedVertexCount(edits))) return -1;
  edits.removedVertices.add(vertex);
  return vertex;
}

/** The element classes `setattrib` takes, by Houdini's names. */
const CLASS_NAMES: Readonly<Record<string, ElementClass>> = {
  point: "point",
  prim: "primitive",
  primitive: "primitive",
  vertex: "vertex",
  detail: "detail",
  global: "detail",
};

/**
 * `setattrib` and its family: queues one value for one element and gives
 * `geohandle`. `className` is Houdini's (`"point"`, `"prim"`, `"vertex"`,
 * `"detail"`, `"global"`); an unknown one queues nothing and gives -1. For a
 * vertex, `element` is a primitive and `vertex` the vertex within it, or
 * `element` is -1 and `vertex` a linear vertex number.
 */
export function setattrib(
  edits: GeometryEdits,
  geohandle: number,
  className: string,
  name: string,
  element: number,
  vertex: number,
  value: number | readonly number[] | string,
  tag: string,
  mode: string,
): number {
  const elementClass = Object.hasOwn(CLASS_NAMES, className) ? CLASS_NAMES[className] : undefined;
  if (geohandle !== 0 || elementClass === undefined || name === "") return -1;
  grow("attribute writes", edits.attributeSets.length);
  const stored = Array.isArray(value) ? [...(value as readonly number[])] : value;
  edits.attributeSets.push({
    elementClass,
    name,
    element: elementClass === "detail" ? 0 : element,
    vertex: elementClass === "vertex" ? vertex : -1,
    value: stored,
    tag,
    mode,
  });
  return geohandle;
}

/**
 * `setpointgroup` and its family: queues membership of one element in group
 * `name` (created if missing) and gives `geohandle`. Mode `"set"` makes it a
 * member when `value` is non-zero and removes it otherwise; `"toggle"` flips
 * membership when `value` is non-zero. Vertices as in `setattrib`.
 */
export function setgroup(
  edits: GeometryEdits,
  geohandle: number,
  groupClass: GroupClass,
  name: string,
  element: number,
  vertex: number,
  value: number,
  mode: string,
): number {
  if (geohandle !== 0 || name === "") return -1;
  grow("group writes", edits.groupSets.length);
  edits.groupSets.push({ groupClass, name, element, vertex: groupClass === "vertex" ? vertex : -1, value, mode });
  return geohandle;
}
