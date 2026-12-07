// What "running over" a class of elements means: how many elements, and the
// element values (@ptnum, @primnum, @vtxnum) of each. Only points in this wave;
// vertices, primitives and detail add an entry each (wave 3), the rest of the
// runtime is the same for all of them.
import { elementCount, type ElementClass, type Geometry } from "../geometry/index.js";
import type { ElementFunction } from "./generate.js";

export type RunClass = {
  readonly elementClass: ElementClass;
  /** Calls `element` once per element of `geometry`, in order. */
  readonly run: (geometry: Geometry, element: ElementFunction) => void;
};

/**
 * Points: @ptnum is the point; @primnum and @vtxnum are -1 (a point belongs to no
 * single primitive). // houdini-check: Houdini's values for them in a point wrangle.
 */
const POINTS: RunClass = {
  elementClass: "point",
  run(geometry, element) {
    const count = elementCount(geometry, "point");
    for (let i = 0; i < count; i++) element(i, i, -1, -1);
  },
};

/** The run class for `runOver`, or undefined if running over it is not supported yet. */
export function runClassFor(runOver: ElementClass): RunClass | undefined {
  return runOver === "point" ? POINTS : undefined;
}
