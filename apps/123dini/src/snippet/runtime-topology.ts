// Run-time helpers of the topology queries (functions-topology.ts): walking the
// mesh of an input from primitives to vertices to points and back.
//
// The point → vertices, point → primitives and neighbour lists, and the
// half-edge index (runtime-hedge.ts), are built from the input on first use and
// kept for the rest of the run, one set per input: `TopologyCache`, carried in
// the run's context. A missing input, or an element number out of range, gives
// -1, 0 or an empty array.
import {
  halfEdgeIndex,
  listItem,
  listItems,
  listLength,
  pointNeighbourLists,
  pointPrimitiveLists,
  pointVertexLists,
  vertexPrimitiveIndex,
  type ElementLists,
  type Geometry,
  type HalfEdgeIndex,
} from "../geometry/index.js";

/** The indexes of one input built so far. */
type InputTopology = {
  readonly geometry: Geometry;
  vertexPrimitive?: Int32Array;
  pointVertices?: ElementLists;
  pointPrimitives?: ElementLists;
  neighbours?: ElementLists;
  halfEdges?: HalfEdgeIndex;
};

/** The topology indexes of a run's inputs, each built on first use. */
export type TopologyCache = {
  readonly inputs: readonly (Geometry | undefined)[];
  readonly byInput: Map<number, InputTopology>;
};

export function topologyCache(inputs: readonly (Geometry | undefined)[]): TopologyCache {
  return { inputs, byInput: new Map() };
}

/** The topology of input `input`, or undefined if there is no such input. */
export function inputTopology(cache: TopologyCache, input: number): InputTopology | undefined {
  const known = cache.byInput.get(input);
  if (known !== undefined) return known;
  const geometry = Number.isInteger(input) && input >= 0 ? cache.inputs[input] : undefined;
  if (geometry === undefined) return undefined;
  const made: InputTopology = { geometry };
  cache.byInput.set(input, made);
  return made;
}

export function vertexPrimitives(t: InputTopology): Int32Array {
  t.vertexPrimitive ??= vertexPrimitiveIndex(t.geometry);
  return t.vertexPrimitive;
}

export function pointVertices(t: InputTopology): ElementLists {
  t.pointVertices ??= pointVertexLists(t.geometry);
  return t.pointVertices;
}

function pointPrimitives(t: InputTopology): ElementLists {
  t.pointPrimitives ??= pointPrimitiveLists(t.geometry, pointVertices(t), vertexPrimitives(t));
  return t.pointPrimitives;
}

function neighbourLists(t: InputTopology): ElementLists {
  t.neighbours ??= pointNeighbourLists(t.geometry);
  return t.neighbours;
}

export function halfEdges(t: InputTopology): HalfEdgeIndex {
  t.halfEdges ??= halfEdgeIndex(t.geometry);
  return t.halfEdges;
}

function isPrim(geometry: Geometry, prim: number): boolean {
  return Number.isInteger(prim) && prim >= 0 && prim < geometry.primitives.count;
}

function isVertex(geometry: Geometry, vertex: number): boolean {
  return Number.isInteger(vertex) && vertex >= 0 && vertex < geometry.vertexPoint.length;
}

/** `int[] primpoints(geo, primnum)`: the points of the primitive's corners, in winding order. */
export function primpoints(cache: TopologyCache, input: number, prim: number): number[] {
  const t = inputTopology(cache, input);
  if (t === undefined || !isPrim(t.geometry, prim)) return [];
  const { primStart, vertexPoint } = t.geometry;
  return Array.from(vertexPoint.subarray(primStart[prim] as number, primStart[prim + 1] as number));
}

/** `int[] primvertices(geo, primnum)`: the primitive's linear vertex numbers, in winding order. */
export function primvertices(cache: TopologyCache, input: number, prim: number): number[] {
  const t = inputTopology(cache, input);
  if (t === undefined || !isPrim(t.geometry, prim)) return [];
  const first = t.geometry.primStart[prim] as number;
  const end = t.geometry.primStart[prim + 1] as number;
  const result: number[] = [];
  for (let v = first; v < end; v++) result.push(v);
  return result;
}

/** `int primvertexcount(geo, primnum)`: how many corners the primitive has; 0 for no primitive. */
export function primvertexcount(cache: TopologyCache, input: number, prim: number): number {
  const t = inputTopology(cache, input);
  if (t === undefined || !isPrim(t.geometry, prim)) return 0;
  return (t.geometry.primStart[prim + 1] as number) - (t.geometry.primStart[prim] as number);
}

/** `int[] pointprims(geo, ptnum)`: the primitives using the point, each once, ascending. */
export function pointprims(cache: TopologyCache, input: number, point: number): number[] {
  const t = inputTopology(cache, input);
  return t === undefined ? [] : listItems(pointPrimitives(t), point);
}

/** `int[] pointvertices(geo, ptnum)`: the linear vertices wired to the point, ascending. */
export function pointvertices(cache: TopologyCache, input: number, point: number): number[] {
  const t = inputTopology(cache, input);
  return t === undefined ? [] : listItems(pointVertices(t), point);
}

/** `int vertexpoint(geo, linearvertex)`: the vertex's point, or -1. */
export function vertexpoint(cache: TopologyCache, input: number, vertex: number): number {
  const t = inputTopology(cache, input);
  if (t === undefined || !isVertex(t.geometry, vertex)) return -1;
  return t.geometry.vertexPoint[vertex] as number;
}

/** `int vertexprim(geo, linearvertex)`: the primitive owning the vertex, or -1. */
export function vertexprim(cache: TopologyCache, input: number, vertex: number): number {
  const t = inputTopology(cache, input);
  if (t === undefined || !isVertex(t.geometry, vertex)) return -1;
  return vertexPrimitives(t)[vertex] as number;
}

/** `int vertexprimindex(geo, linearvertex)`: which corner of its primitive the vertex is, or -1. */
export function vertexprimindex(cache: TopologyCache, input: number, vertex: number): number {
  const t = inputTopology(cache, input);
  if (t === undefined || !isVertex(t.geometry, vertex)) return -1;
  return vertex - (t.geometry.primStart[vertexPrimitives(t)[vertex] as number] as number);
}

/** `int vertexindex(geo, primnum, vertex)`: the linear vertex of a primitive's corner, or -1. */
export function vertexindex(cache: TopologyCache, input: number, prim: number, corner: number): number {
  const t = inputTopology(cache, input);
  if (t === undefined || !isPrim(t.geometry, prim) || !Number.isInteger(corner) || corner < 0) return -1;
  const v = (t.geometry.primStart[prim] as number) + corner;
  return v < (t.geometry.primStart[prim + 1] as number) ? v : -1;
}

/** `int primpoint(geo, primnum, vertex)`: the point of a primitive's corner, or -1. */
export function primpoint(cache: TopologyCache, input: number, prim: number, corner: number): number {
  const v = vertexindex(cache, input, prim, corner);
  return v < 0 ? -1 : ((cache.inputs[input] as Geometry).vertexPoint[v] as number);
}

/** `int[] neighbours(geo, ptnum)`: the points sharing an edge with the point, each once, ascending. */
export function neighbours(cache: TopologyCache, input: number, point: number): number[] {
  const t = inputTopology(cache, input);
  return t === undefined ? [] : listItems(neighbourLists(t), point);
}

/** `int neighbourcount(geo, ptnum)`: how many points share an edge with the point. */
export function neighbourcount(cache: TopologyCache, input: number, point: number): number {
  const t = inputTopology(cache, input);
  return t === undefined ? 0 : listLength(neighbourLists(t), point);
}

/** `int neighbour(geo, ptnum, neighbournum)`: the point's `neighbournum`th neighbour (as `neighbours` orders them), or -1. */
export function neighbour(cache: TopologyCache, input: number, point: number, n: number): number {
  const t = inputTopology(cache, input);
  return t === undefined ? -1 : listItem(neighbourLists(t), point, n);
}
