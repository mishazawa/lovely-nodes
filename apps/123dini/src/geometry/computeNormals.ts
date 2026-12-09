// Normals from the shape of the faces, for the Normal node: per vertex with a cusp
// angle, per point, per primitive and for the detail. Only closed polygons are faces;
// open polylines add nothing. Each face around a point adds its unit normal times a
// weight: 1, the face's corner angle at that point, or the face's area.
import { positions, type Geometry } from "./geometry.js";
import { pointVertexLists } from "./pointLists.js";
import { vertexPrimitiveIndex } from "./topology.js";

export type NormalWeighting = "equal" | "angle" | "area";

export type NormalOptions = {
  readonly weighting: NormalWeighting;
  /** Vertex normals only: faces whose normals differ from the vertex's face by more than this many degrees do not count. */
  readonly cuspAngle: number;
  /** One byte per primitive, non-zero for the faces that count; absent: all. */
  readonly faces?: Uint8Array | undefined;
};

/** Per primitive its unit normal (zero for a degenerate one, an open polyline or one left out) and its area. */
type Faces = { readonly normals: Float64Array; readonly areas: Float64Array; readonly counts: Uint8Array };

function faceData(geometry: Geometry, faces: Uint8Array | undefined): Faces {
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  const prims = geometry.primitives.count;
  const normals = new Float64Array(prims * 3);
  const areas = new Float64Array(prims);
  const counts = new Uint8Array(prims);
  for (let prim = 0; prim < prims; prim++) {
    if (primClosed[prim] === 0 || (faces !== undefined && faces[prim] === 0)) continue;
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (end - start < 3) continue;
    // Newell's method: the vector's length is twice the area.
    let nx = 0, ny = 0, nz = 0;
    for (let v = start; v < end; v++) {
      const a = (vertexPoint[v] as number) * 3;
      const b = (vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
      nx += ((p[a + 1] as number) - (p[b + 1] as number)) * ((p[a + 2] as number) + (p[b + 2] as number));
      ny += ((p[a + 2] as number) - (p[b + 2] as number)) * ((p[a] as number) + (p[b] as number));
      nz += ((p[a] as number) - (p[b] as number)) * ((p[a + 1] as number) + (p[b + 1] as number));
    }
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (length === 0) continue;
    normals[prim * 3] = nx / length;
    normals[prim * 3 + 1] = ny / length;
    normals[prim * 3 + 2] = nz / length;
    areas[prim] = length / 2;
    counts[prim] = 1;
  }
  return { normals, areas, counts };
}

/** The angle of the polygon's corner at vertex `v` (radians), between the edges to its neighbours. */
function cornerAngle(geometry: Geometry, p: Float32Array, prim: number, v: number): number {
  const start = geometry.primStart[prim] as number;
  const end = geometry.primStart[prim + 1] as number;
  const at = (geometry.vertexPoint[v] as number) * 3;
  const before = (geometry.vertexPoint[v > start ? v - 1 : end - 1] as number) * 3;
  const after = (geometry.vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
  const ax = (p[before] as number) - (p[at] as number), ay = (p[before + 1] as number) - (p[at + 1] as number), az = (p[before + 2] as number) - (p[at + 2] as number);
  const bx = (p[after] as number) - (p[at] as number), by = (p[after + 1] as number) - (p[at + 1] as number), bz = (p[after + 2] as number) - (p[at + 2] as number);
  const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz);
  if (la === 0 || lb === 0) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb))));
}

function weightOf(geometry: Geometry, p: Float32Array, faces: Faces, weighting: NormalWeighting, prim: number, v: number): number {
  if (weighting === "area") return faces.areas[prim] as number;
  if (weighting === "angle") return cornerAngle(geometry, p, prim, v);
  return 1;
}

function normalizeRows(values: Float32Array): Float32Array {
  for (let i = 0; i < values.length; i += 3) {
    const x = values[i] as number, y = values[i + 1] as number, z = values[i + 2] as number;
    const length = Math.sqrt(x * x + y * y + z * z);
    if (length === 0) continue;
    values[i] = (values[i] as number) / length;
    values[i + 1] = (values[i + 1] as number) / length;
    values[i + 2] = (values[i + 2] as number) / length;
  }
  return values;
}

/**
 * Per vertex, the weight its face's normal gets at the vertex's point: 1, the face's
 * corner angle there, or its area; computed once, as each vertex is read many times.
 */
function vertexWeights(geometry: Geometry, p: Float32Array, faces: Faces, weighting: NormalWeighting): Float64Array {
  const weights = new Float64Array(geometry.vertices.count);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    if (faces.counts[prim] === 0) continue;
    const end = geometry.primStart[prim + 1] as number;
    for (let v = geometry.primStart[prim] as number; v < end; v++) weights[v] = weightOf(geometry, p, faces, weighting, prim, v);
  }
  return weights;
}

/** Point normals from face data already computed. */
function pointNormalsOf(geometry: Geometry, faces: Faces, weights: Float64Array): Float32Array {
  const out = new Float32Array(geometry.points.count * 3);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    if (faces.counts[prim] === 0) continue;
    const nx = faces.normals[prim * 3] as number, ny = faces.normals[prim * 3 + 1] as number, nz = faces.normals[prim * 3 + 2] as number;
    const end = geometry.primStart[prim + 1] as number;
    for (let v = geometry.primStart[prim] as number; v < end; v++) {
      const w = weights[v] as number;
      const point = (geometry.vertexPoint[v] as number) * 3;
      out[point] = (out[point] as number) + w * nx;
      out[point + 1] = (out[point + 1] as number) + w * ny;
      out[point + 2] = (out[point + 2] as number) + w * nz;
    }
  }
  return normalizeRows(out);
}

/** One unit normal per point, `xyz` each: the weighted faces around it; zero where no face is. */
export function computePointNormals(geometry: Geometry, options: NormalOptions): Float32Array {
  const p = positions(geometry).values;
  const faces = faceData(geometry, options.faces);
  return pointNormalsOf(geometry, faces, vertexWeights(geometry, p, faces, options.weighting));
}

/**
 * One unit normal per vertex, `xyz` each: the weighted faces around its point whose
 * normals are within the cusp angle of its own face's, so edges sharper than it stay
 * hard. A vertex of no face (a polyline's, a degenerate polygon's, one left out) gets
 * its point's normal.
 */
export function computeVertexNormals(geometry: Geometry, options: NormalOptions): Float32Array {
  const p = positions(geometry).values;
  const faces = faceData(geometry, options.faces);
  const weights = vertexWeights(geometry, p, faces, options.weighting);
  const lists = pointVertexLists(geometry);
  const vertexPrim = vertexPrimitiveIndex(geometry);
  // Only vertices of no face need them; most geometry has none.
  let pointNormals: Float32Array | undefined;
  const cosCusp = Math.cos((Math.min(180, Math.max(0, options.cuspAngle)) * Math.PI) / 180);
  // A little slack, so faces at exactly the cusp angle (a box at 90°) count as the setting says.
  const threshold = cosCusp - 1e-6;
  const out = new Float32Array(geometry.vertices.count * 3);
  for (let v = 0; v < geometry.vertices.count; v++) {
    const prim = vertexPrim[v] as number;
    const point = geometry.vertexPoint[v] as number;
    if (faces.counts[prim] === 0) {
      pointNormals ??= pointNormalsOf(geometry, faces, weights);
      out.set(pointNormals.subarray(point * 3, point * 3 + 3), v * 3);
      continue;
    }
    const fx = faces.normals[prim * 3] as number, fy = faces.normals[prim * 3 + 1] as number, fz = faces.normals[prim * 3 + 2] as number;
    let sx = 0, sy = 0, sz = 0;
    const end = lists.start[point + 1] as number;
    for (let k = lists.start[point] as number; k < end; k++) {
      const w = lists.items[k] as number;
      const other = vertexPrim[w] as number;
      if (faces.counts[other] === 0) continue;
      const ox = faces.normals[other * 3] as number, oy = faces.normals[other * 3 + 1] as number, oz = faces.normals[other * 3 + 2] as number;
      if (other !== prim && fx * ox + fy * oy + fz * oz < threshold) continue;
      const weight = weights[w] as number;
      sx += weight * ox;
      sy += weight * oy;
      sz += weight * oz;
    }
    // A face whose corner has no weight (a zero angle) still has a direction: its own.
    if (sx === 0 && sy === 0 && sz === 0) {
      sx = fx;
      sy = fy;
      sz = fz;
    }
    out[v * 3] = sx;
    out[v * 3 + 1] = sy;
    out[v * 3 + 2] = sz;
  }
  return normalizeRows(out);
}

/** One unit normal per primitive, `xyz` each; zero for an open polyline, a degenerate polygon or one left out. */
export function computePrimitiveNormals(geometry: Geometry, options: Pick<NormalOptions, "faces">): Float32Array {
  return Float32Array.from(faceData(geometry, options.faces).normals);
}

/** The detail's normal: the faces' normals weighted by area, summed and made unit; zero without faces. */
export function computeDetailNormal(geometry: Geometry, options: Pick<NormalOptions, "faces">): Float32Array {
  const faces = faceData(geometry, options.faces);
  const out = new Float32Array(3);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    for (let k = 0; k < 3; k++) out[k] = (out[k] as number) + (faces.areas[prim] as number) * (faces.normals[prim * 3 + k] as number);
  }
  return normalizeRows(out);
}
