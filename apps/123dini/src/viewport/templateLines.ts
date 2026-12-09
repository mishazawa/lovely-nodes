// The Template flag's reference wire (ADR 0022): every edge of the templated nodes'
// geometries as one line list, drawn grey under the display geometry and never picked.
// Pure, so it is tested headless.
import { geometryEdges, positions, type Geometry } from "../geometry/index.js";

/** Segment ends, `xyz` each, two per edge: every edge of every geometry once, in order. */
export function templateLines(geometries: readonly Geometry[]): Float32Array {
  let segments = 0;
  for (const geometry of geometries) segments += geometryEdges(geometry).length / 2;
  const lines = new Float32Array(segments * 6);
  let n = 0;
  for (const geometry of geometries) {
    const p = positions(geometry).values;
    const edges = geometryEdges(geometry);
    for (let i = 0; i < edges.length; i++) {
      const point = (edges[i] as number) * 3;
      lines[n++] = p[point] as number;
      lines[n++] = p[point + 1] as number;
      lines[n++] = p[point + 2] as number;
    }
  }
  return lines;
}
