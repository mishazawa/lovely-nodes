// Copies of one geometry, each moved by its own matrix: the work of Copy to Points.
// And the matrices Houdini gives copies from a target point's attributes.
import type { FloatAttribute } from "./attribute.js";
import { mergeEdgeGroups } from "./edges.js";
import type { ElementTable, Geometry } from "./geometry.js";
import { gatherTable } from "./gatherRows.js";
import {
  frameRotation,
  IDENTITY,
  multiply,
  normalMatrix,
  quaternionRotation,
  scaling,
  translation,
  type Matrix4,
} from "./transformMatrix.js";

/**
 * `matrices.length` copies of `source`, copy after copy: copy c holds points
 * `c * points .. (c+1) * points - 1`, and the same for vertices and primitives. Every
 * attribute and group comes along; `P` and vector `N` columns are moved by the copy's
 * matrix. The detail is the source's. No matrices: an empty copy of the tables.
 */
export function copyGeometry(source: Geometry, matrices: readonly Matrix4[]): Geometry {
  const copies = matrices.length;
  const points = repeatTable(source.points, copies);
  const vertices = repeatTable(source.vertices, copies);
  const primitives = repeatTable(source.primitives, copies);

  const pointCount = source.points.count;
  const vertexCount = source.vertices.count;
  const primCount = source.primitives.count;
  const vertexPoint = new Int32Array(vertexCount * copies);
  const primStart = new Int32Array(primCount * copies + 1);
  const primClosed = new Uint8Array(primCount * copies);
  for (let c = 0; c < copies; c++) {
    primClosed.set(source.primClosed, c * primCount);
    for (let v = 0; v < vertexCount; v++) vertexPoint[c * vertexCount + v] = (source.vertexPoint[v] as number) + c * pointCount;
    for (let prim = 1; prim <= primCount; prim++) {
      primStart[c * primCount + prim] = (source.primStart[prim] as number) + c * vertexCount;
    }
  }

  // The gathered columns are new, so moving them in place touches nothing of the source.
  const p = points.attributes.get("P");
  for (let c = 0; c < copies; c++) {
    const m = matrices[c] as Matrix4;
    if (p !== undefined && p.type === "vector") movePositions(p, m, c * pointCount, pointCount);
    const n = normalMatrix(m);
    for (const [table, rows] of [[points, pointCount], [vertices, vertexCount], [primitives, primCount]] as const) {
      const normal = table.attributes.get("N");
      if (normal !== undefined && normal.type === "vector") turnNormals(normal, n, c * rows, rows);
    }
  }

  const edgeGroups = mergeEdgeGroups(Array.from({ length: copies }, (_, c) => ({ groups: source.edgeGroups, offset: c * pointCount })));
  return { points, vertices, primitives, detail: source.detail, vertexPoint, primStart, primClosed, edgeGroups };
}

function repeatTable(table: ElementTable, copies: number): ElementTable {
  const sources = new Int32Array(table.count * copies);
  for (let i = 0; i < sources.length; i++) sources[i] = i % Math.max(1, table.count);
  return gatherTable(table, sources);
}

function movePositions(p: FloatAttribute, m: Matrix4, first: number, rows: number): void {
  for (let row = first; row < first + rows; row++) {
    const i = row * 3;
    const x = p.values[i] as number;
    const y = p.values[i + 1] as number;
    const z = p.values[i + 2] as number;
    p.values[i] = x * (m[0] as number) + y * (m[4] as number) + z * (m[8] as number) + (m[12] as number);
    p.values[i + 1] = x * (m[1] as number) + y * (m[5] as number) + z * (m[9] as number) + (m[13] as number);
    p.values[i + 2] = x * (m[2] as number) + y * (m[6] as number) + z * (m[10] as number) + (m[14] as number);
  }
}

function turnNormals(normal: FloatAttribute, n: readonly number[], first: number, rows: number): void {
  for (let row = first; row < first + rows; row++) {
    const i = row * 3;
    const x = normal.values[i] as number;
    const y = normal.values[i + 1] as number;
    const z = normal.values[i + 2] as number;
    const nx = x * (n[0] as number) + y * (n[3] as number) + z * (n[6] as number);
    const ny = x * (n[1] as number) + y * (n[4] as number) + z * (n[7] as number);
    const nz = x * (n[2] as number) + y * (n[5] as number) + z * (n[8] as number);
    const length = Math.hypot(nx, ny, nz);
    const scale = length === 0 ? 0 : Math.hypot(x, y, z) / length;
    normal.values[i] = nx * scale;
    normal.values[i + 1] = ny * scale;
    normal.values[i + 2] = nz * scale;
  }
}

/**
 * One matrix per point of `target`, as Houdini places copies: scale by `pscale`
 * (float) times `scale` (vector), then rotate by `orient` (vector4 quaternion) or,
 * without it, turn +Z to `N` with +Y towards `up` (default +Y), then move to `P`.
 * Missing attributes, or ones of another type, leave that part out.
 */
export function pointInstanceMatrices(target: Geometry): Matrix4[] {
  const attributes = target.points.attributes;
  const float = (name: string, type: FloatAttribute["type"]): FloatAttribute | undefined => {
    const attribute = attributes.get(name);
    return attribute !== undefined && attribute.type === type ? attribute : undefined;
  };
  const p = float("P", "vector");
  const pscale = float("pscale", "float");
  const scale = float("scale", "vector");
  const orient = float("orient", "vector4");
  const normal = float("N", "vector");
  const up = float("up", "vector");

  const matrices: Matrix4[] = [];
  for (let point = 0; point < target.points.count; point++) {
    const uniform = pscale === undefined ? 1 : (pscale.values[point] as number);
    const sx = uniform * (scale === undefined ? 1 : (scale.values[point * 3] as number));
    const sy = uniform * (scale === undefined ? 1 : (scale.values[point * 3 + 1] as number));
    const sz = uniform * (scale === undefined ? 1 : (scale.values[point * 3 + 2] as number));
    let m = sx === 1 && sy === 1 && sz === 1 ? IDENTITY : scaling([sx, sy, sz]);

    if (orient !== undefined) {
      const at = point * 4;
      m = multiply(m, quaternionRotation(orient.values[at] as number, orient.values[at + 1] as number, orient.values[at + 2] as number, orient.values[at + 3] as number));
    } else if (normal !== undefined) {
      const at = point * 3;
      const upVector: [number, number, number] =
        up === undefined ? [0, 1, 0] : [up.values[at] as number, up.values[at + 1] as number, up.values[at + 2] as number];
      m = multiply(m, frameRotation([normal.values[at] as number, normal.values[at + 1] as number, normal.values[at + 2] as number], upVector));
    }

    if (p !== undefined) {
      m = multiply(m, translation([p.values[point * 3] as number, p.values[point * 3 + 1] as number, p.values[point * 3 + 2] as number]));
    }
    matrices.push(m);
  }
  return matrices;
}
