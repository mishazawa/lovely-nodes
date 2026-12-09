// The angle at each edge between the two faces that share it (ADR 0015): 0 where they
// lie flat, 90 at a box's edge. For the Group node's edge-angle test and PolyBevel.
import { edgeLookup, geometryEdges } from "./edges.js";
import { positions, type Geometry } from "./geometry.js";
import { polygonNormal } from "./polygonNormal.js";

/**
 * Per edge of `geometryEdges(geometry)`, the angle in degrees between the normals of
 * the two closed polygons sharing it; NaN for an edge of one face, of more than two,
 * or of polylines only.
 */
export function edgeAngles(geometry: Geometry): Float64Array {
  const edges = geometryEdges(geometry);
  const lookup = edgeLookup(edges);
  const count = edges.length / 2;
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  const faces = new Int32Array(count * 2).fill(-1);
  const faceCount = new Int32Array(count);
  const normals: number[][] = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    normals.push(primClosed[prim] === 1 && end - start >= 3 ? polygonNormal(p, vertexPoint, start, end) : []);
    if (primClosed[prim] !== 1 || end - start < 3) continue;
    for (let v = start; v < end; v++) {
      const e = lookup(vertexPoint[v] as number, vertexPoint[v + 1 < end ? v + 1 : start] as number);
      if (e < 0) continue;
      if ((faceCount[e] as number) < 2) faces[e * 2 + (faceCount[e] as number)] = prim;
      faceCount[e] = (faceCount[e] as number) + 1;
    }
  }
  const out = new Float64Array(count).fill(NaN);
  for (let e = 0; e < count; e++) {
    if (faceCount[e] !== 2) continue;
    const a = normals[faces[e * 2] as number] as number[];
    const b = normals[faces[e * 2 + 1] as number] as number[];
    const cos = (a[0] as number) * (b[0] as number) + (a[1] as number) * (b[1] as number) + (a[2] as number) * (b[2] as number);
    out[e] = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  }
  return out;
}
