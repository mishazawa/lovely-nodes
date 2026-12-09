// What "running over" a class of elements means (SideFX `vex/snippets`): the
// elements, the element values of each, and where an attribute is looked up.
//
// Element values (computed once per run from the topology):
// - points: @ptnum the point; @vtxnum the lowest-numbered vertex wired to it and
//   @primnum that vertex's primitive, -1 if none; @numvtx the vertices of that
//   primitive (0 if none).
// - vertices: @vtxnum the linear vertex, @ptnum its point, @primnum its primitive,
//   @numvtx that primitive's vertex count.
// - primitives: @primnum the primitive, @vtxnum its 0th vertex (linear index) and
//   @ptnum that vertex's point, -1 if it has none; @numvtx its vertex count.
// - detail: one element; @ptnum, @primnum, @vtxnum -1; @numvtx all vertices.
// // houdini-check: the -1 values and @vtxnum of a primitive as a linear index.
//
// Lookup for reads, first class that has the name wins: vertices → vertex,
// point, primitive, detail; primitives → primitive, detail; points → point,
// detail; detail → detail. Writes always go to the run-over class.
import {
  elementCount,
  pointFirstVertexIndex,
  pointPrimitiveIndex,
  vertexPrimitiveIndex,
  type ElementClass,
  type Geometry,
} from "../geometry/index.js";
import type { ElementFunction, RowSource } from "./generate.js";

/** One place a read looks: a class, and which element number picks the row (detail: always row 0). */
export type LookupStep = { readonly elementClass: ElementClass; readonly row: RowSource | "detail" };

export type RunClass = {
  readonly elementClass: ElementClass;
  readonly lookup: readonly LookupStep[];
  /**
   * Calls `element` once per element of `geometry`, in order; with `only`, just for
   * the elements whose byte in it is 1 (the node's Group). Detail ignores `only`.
   */
  readonly run: (geometry: Geometry, element: ElementFunction, only?: Uint8Array) => void;
};

const DETAIL_STEP: LookupStep = { elementClass: "detail", row: "detail" };

function vertexCount(primStart: Int32Array, prim: number): number {
  return prim < 0 ? 0 : (primStart[prim + 1] as number) - (primStart[prim] as number);
}

const POINTS: RunClass = {
  elementClass: "point",
  lookup: [{ elementClass: "point", row: "element" }, DETAIL_STEP],
  run(geometry, element, only) {
    const count = elementCount(geometry, "point");
    const firstVertex = pointFirstVertexIndex(geometry);
    const prims = pointPrimitiveIndex(geometry);
    for (let i = 0; i < count; i++) {
      if (only !== undefined && only[i] !== 1) continue;
      const prim = prims[i] as number;
      element(i, i, prim, firstVertex[i] as number, vertexCount(geometry.primStart, prim));
    }
  },
};

const VERTICES: RunClass = {
  elementClass: "vertex",
  lookup: [
    { elementClass: "vertex", row: "element" },
    { elementClass: "point", row: "point" },
    { elementClass: "primitive", row: "primitive" },
    DETAIL_STEP,
  ],
  run(geometry, element, only) {
    const count = elementCount(geometry, "vertex");
    const prims = vertexPrimitiveIndex(geometry);
    const { vertexPoint, primStart } = geometry;
    for (let v = 0; v < count; v++) {
      if (only !== undefined && only[v] !== 1) continue;
      const prim = prims[v] as number;
      element(v, vertexPoint[v] as number, prim, v, vertexCount(primStart, prim));
    }
  },
};

const PRIMITIVES: RunClass = {
  elementClass: "primitive",
  lookup: [{ elementClass: "primitive", row: "element" }, DETAIL_STEP],
  run(geometry, element, only) {
    const count = elementCount(geometry, "primitive");
    const { vertexPoint, primStart } = geometry;
    for (let p = 0; p < count; p++) {
      if (only !== undefined && only[p] !== 1) continue;
      const n = vertexCount(primStart, p);
      const first = n > 0 ? (primStart[p] as number) : -1;
      element(p, first < 0 ? -1 : (vertexPoint[first] as number), p, first, n);
    }
  },
};

const DETAIL: RunClass = {
  elementClass: "detail",
  lookup: [DETAIL_STEP],
  run(geometry, element) {
    element(0, -1, -1, -1, geometry.vertices.count);
  },
};

export function runClassFor(runOver: ElementClass): RunClass {
  switch (runOver) {
    case "point":
      return POINTS;
    case "vertex":
      return VERTICES;
    case "primitive":
      return PRIMITIVES;
    case "detail":
      return DETAIL;
  }
}
