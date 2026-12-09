// glTF 2.0 as one binary `.glb` (export, #30). One mesh: closed polygons triangulated
// (ear clipping, as the viewport) and open polylines as line segments, over one
// glTF vertex per geometry vertex, so vertex attributes keep their seams. Each vertex
// carries POSITION (its point's P), NORMAL (`N` of the vertex, point or primitive,
// else its polygon's normal), and COLOR_0 (`Cd`) and TEXCOORD_0 (`uv`, v flipped:
// glTF's origin is the top left) when the geometry has them. Loose points, groups and
// other attributes are not written. Pure: the geometry is only read.
import { cornerColumn, cornerColumnRow } from "./cornerColumn.js";
import { positions, type Geometry } from "./geometry.js";
import { polygonNormal } from "./polygonNormal.js";
import { triangulate } from "./triangulate.js";

const FLOAT = 5126;
const UNSIGNED_INT = 5125;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const TRIANGLES = 4;
const LINES = 1;

type Accessor = Record<string, unknown>;

/** The geometry as the bytes of a `.glb` file. */
export function writeGlb(geometry: Geometry): Uint8Array {
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  const vertexCount = vertexPoint.length;

  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const n = cornerColumn(geometry, "N", 3, ["vertex", "point", "primitive"]);
  const cd = cornerColumn(geometry, "Cd", 3, ["vertex", "point", "primitive", "detail"]);
  const uv = cornerColumn(geometry, "uv", 2, ["vertex", "point"]);
  const color = cd === undefined ? undefined : new Float32Array(vertexCount * 3);
  const texcoord = uv === undefined ? undefined : new Float32Array(vertexCount * 2);
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    const flat = n === undefined ? unit(polygonNormal(p, vertexPoint, start, end)) : undefined;
    for (let v = start; v < end; v++) {
      const point = vertexPoint[v] as number;
      for (let i = 0; i < 3; i++) position[v * 3 + i] = p[point * 3 + i] as number;
      const nn = n === undefined ? (flat as readonly number[]) : unit(rowOf(n.values, n.size, cornerColumnRow(n, geometry, v, prim)));
      for (let i = 0; i < 3; i++) normal[v * 3 + i] = nn[i] as number;
      if (cd !== undefined && color !== undefined) {
        const r = cornerColumnRow(cd, geometry, v, prim);
        for (let i = 0; i < 3; i++) color[v * 3 + i] = cd.values[r * cd.size + i] as number;
      }
      if (uv !== undefined && texcoord !== undefined) {
        const r = cornerColumnRow(uv, geometry, v, prim);
        texcoord[v * 2] = uv.values[r * uv.size] as number;
        texcoord[v * 2 + 1] = 1 - (uv.values[r * uv.size + 1] as number);
      }
    }
  }

  const triangles = new Uint32Array(triangulate(geometry).vertices);
  let segments = 0;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const corners = (primStart[prim + 1] as number) - (primStart[prim] as number);
    if (primClosed[prim] === 0 && corners >= 2) segments += corners - 1;
    else if (primClosed[prim] === 1 && corners === 2) segments += 1;
  }
  const lines = new Uint32Array(segments * 2);
  let at = 0;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (primClosed[prim] === 1 && end - start !== 2) continue;
    for (let v = start; v + 1 < end; v++) {
      lines[at++] = v;
      lines[at++] = v + 1;
    }
  }

  const views: Record<string, unknown>[] = [];
  const accessors: Accessor[] = [];
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  function add(data: Float32Array | Uint32Array, accessor: Accessor, target: number): number {
    views.push({ buffer: 0, byteOffset: byteLength, byteLength: data.byteLength, target });
    chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    byteLength += data.byteLength;
    accessors.push({ bufferView: views.length - 1, componentType: data instanceof Float32Array ? FLOAT : UNSIGNED_INT, ...accessor });
    return accessors.length - 1;
  }

  const meshPrimitives: Record<string, unknown>[] = [];
  if (triangles.length + lines.length > 0) {
    const attributes: Record<string, number> = {
      POSITION: add(position, { count: vertexCount, type: "VEC3", ...bounds(position) }, ARRAY_BUFFER),
      NORMAL: add(normal, { count: vertexCount, type: "VEC3" }, ARRAY_BUFFER),
    };
    if (color !== undefined) attributes["COLOR_0"] = add(color, { count: vertexCount, type: "VEC3" }, ARRAY_BUFFER);
    if (texcoord !== undefined) attributes["TEXCOORD_0"] = add(texcoord, { count: vertexCount, type: "VEC2" }, ARRAY_BUFFER);
    if (triangles.length > 0) meshPrimitives.push({ attributes, indices: add(triangles, { count: triangles.length, type: "SCALAR" }, ELEMENT_ARRAY_BUFFER), mode: TRIANGLES });
    if (lines.length > 0) meshPrimitives.push({ attributes, indices: add(lines, { count: lines.length, type: "SCALAR" }, ELEMENT_ARRAY_BUFFER), mode: LINES });
  }

  const hasMesh = meshPrimitives.length > 0;
  const json = {
    asset: { version: "2.0", generator: "123dini" },
    scene: 0,
    scenes: [{ nodes: hasMesh ? [0] : [] }],
    ...(hasMesh
      ? {
          nodes: [{ mesh: 0 }],
          meshes: [{ primitives: meshPrimitives }],
          accessors,
          bufferViews: views,
          buffers: [{ byteLength }],
        }
      : {}),
  };
  return glbBytes(asciiBytes(JSON.stringify(json)), chunks, byteLength);
}

/** The GLB container: a 12-byte header, the JSON chunk padded with spaces, the binary chunk padded with zeros. */
function glbBytes(json: Uint8Array, chunks: readonly Uint8Array[], binLength: number): Uint8Array {
  const jsonPadded = padded(json.length);
  const binPadded = padded(binLength);
  const total = 12 + 8 + jsonPadded + (binLength > 0 ? 8 + binPadded : 0);
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonPadded, true);
  view.setUint32(16, 0x4e4f534a, true); // "JSON"
  bytes.set(json, 20);
  bytes.fill(0x20, 20 + json.length, 20 + jsonPadded);
  if (binLength > 0) {
    let at = 20 + jsonPadded;
    view.setUint32(at, binPadded, true);
    view.setUint32(at + 4, 0x004e4942, true); // "BIN\0"
    at += 8;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
  }
  return bytes;
}

function padded(length: number): number {
  return Math.ceil(length / 4) * 4;
}

/** JSON text as bytes, every character past ASCII escaped first, so it is valid UTF-8 without an encoder. */
function asciiBytes(text: string): Uint8Array {
  const ascii = text.replace(/[\u0080-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  const bytes = new Uint8Array(ascii.length);
  for (let i = 0; i < ascii.length; i++) bytes[i] = ascii.charCodeAt(i);
  return bytes;
}

function bounds(values: Float32Array): { readonly min: number[]; readonly max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < values.length; i++) {
    const axis = i % 3;
    const value = values[i] as number;
    if (value < (min[axis] as number)) min[axis] = value;
    if (value > (max[axis] as number)) max[axis] = value;
  }
  // Float32 values written back exactly as the accessor holds them.
  return { min: min.map(Math.fround), max: max.map(Math.fround) };
}

function rowOf(values: Float32Array, size: number, r: number): number[] {
  return [values[r * size] as number, values[r * size + 1] as number, values[r * size + 2] as number];
}

/** A unit vector, or +Y for a zero one (glTF normals must be unit length). */
function unit(v: readonly number[]): number[] {
  const length = Math.hypot(v[0] as number, v[1] as number, v[2] as number);
  return length > 0 ? v.map((c) => c / length) : [0, 1, 0];
}
