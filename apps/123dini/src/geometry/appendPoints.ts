// Adding points to a geometry: a new geometry whose points table has more rows.
// Every point column is reallocated (its row count changes); vertices,
// primitives, detail and the topology arrays are shared with the input.
import type { Geometry } from "./geometry.js";
import { gatherTable, keepRowsAndAdd } from "./gatherRows.js";

/**
 * A new geometry with one point added per `xyz` triple of `positions`, after the
 * existing points. A new point has that `P`, every other point attribute's
 * default, and is in no group, unless `copyFrom` names a point for it
 * (`copyFrom[i]` for the i-th added point, -1 for none): then it is a copy of that
 * point, every attribute and group, and its triple is ignored. A point may copy
 * an added point before it. With no positions the input itself comes back.
 * Throws when `positions` is not whole triples, `copyFrom` has the wrong length or
 * names a point that does not exist yet: those are programming errors.
 */
export function appendPoints(geometry: Geometry, positions: ArrayLike<number>, copyFrom?: ArrayLike<number>): Geometry {
  if (positions.length % 3 !== 0) throw new Error(`appendPoints: ${positions.length} numbers are not whole xyz triples`);
  const added = positions.length / 3;
  if (copyFrom !== undefined && copyFrom.length !== added) {
    throw new Error(`appendPoints: ${copyFrom.length} sources for ${added} points`);
  }
  if (added === 0) return geometry;
  const oldCount = geometry.points.count;
  const sources = keepRowsAndAdd(oldCount, added);
  if (copyFrom !== undefined) {
    for (let i = 0; i < added; i++) {
      // A copy of an added point copies what that point was copied from.
      const source = copyFrom[i] as number;
      if (source >= oldCount + i || source < -1 || !Number.isInteger(source)) {
        throw new Error(`appendPoints: added point ${i} copies point ${source}, which does not exist yet`);
      }
      sources[oldCount + i] = source >= oldCount ? (sources[source] as number) : source;
    }
  }
  const points = gatherTable(geometry.points, sources);
  const p = points.attributes.get("P");
  if (p !== undefined && p.type === "vector") {
    for (let i = 0; i < added; i++) {
      // A copy of an old point already has its P; a new point, or a copy of one, takes the triple.
      const from = positionIndex(copyFrom, i, oldCount);
      if (from < 0) continue;
      for (let c = 0; c < 3; c++) p.values[(oldCount + i) * 3 + c] = positions[from * 3 + c] as number;
    }
  }
  return { ...geometry, points };
}

/** For added point `i`, the added point whose triple gives its position (following copies), or -1 for an old point. */
function positionIndex(copyFrom: ArrayLike<number> | undefined, i: number, oldCount: number): number {
  let index = i;
  for (;;) {
    const source = copyFrom === undefined ? -1 : (copyFrom[index] as number);
    if (source < 0) return index;
    if (source < oldCount) return -1;
    index = source - oldCount;
  }
}
