// A geometry straight from typed arrays: positions and polygon topology, nothing else.
// For generators (Box, Grid) that compute their tables in a loop; the arrays become the
// geometry's columns, so the caller must not write to them afterwards.
import { createAttribute } from "./attribute.js";
import { allClosed, type Geometry } from "./geometry.js";

/**
 * A geometry whose points are the `xyz` triples of `positions` and whose polygons are
 * given by `vertexPoint` and `primStart` (see Geometry); `primClosed` says which are
 * open polylines (0), every one closed when absent. Throws on arrays that do not
 * fit together: this is a builder for code, not for user data.
 */
export function polygonGeometry(
  positions: Float32Array,
  vertexPoint: Int32Array,
  primStart: Int32Array,
  primClosed?: Uint8Array,
): Geometry {
  if (positions.length % 3 !== 0) throw new Error(`polygonGeometry: ${positions.length} numbers are not whole xyz triples`);
  const pointCount = positions.length / 3;
  const primCount = primStart.length - 1;
  if (primCount < 0 || primStart[0] !== 0 || primStart[primCount] !== vertexPoint.length) {
    throw new Error("polygonGeometry: primStart must run from 0 to the number of vertices");
  }
  if (primClosed !== undefined && primClosed.length !== primCount) {
    throw new Error(`polygonGeometry: primClosed has ${primClosed.length} entries for ${primCount} primitives`);
  }
  for (let v = 0; v < vertexPoint.length; v++) {
    const point = vertexPoint[v] as number;
    if (point < 0 || point >= pointCount) throw new Error(`polygonGeometry: vertex ${v} refers to point ${point}, there are ${pointCount}`);
  }
  const p = { ...createAttribute("vector", 0), values: positions };
  return {
    points: { count: pointCount, attributes: new Map([["P", p]]), groups: new Map() },
    vertices: { count: vertexPoint.length, attributes: new Map(), groups: new Map() },
    primitives: { count: primCount, attributes: new Map(), groups: new Map() },
    detail: { count: 1, attributes: new Map() },
    vertexPoint,
    primStart,
    primClosed: primClosed ?? allClosed(primCount),
    edgeGroups: new Map(),
  };
}
