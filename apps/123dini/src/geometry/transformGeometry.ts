// Moving a geometry by a matrix: a new geometry with new `P` and, where present, new
// `N` columns (point, vertex, primitive; vectors only), every other column shared.
// With a selection only the selected rows move; the others keep their values.
import type { Attribute, FloatAttribute } from "./attribute.js";
import type { ElementSelection } from "./elementSelection.js";
import type { ElementTable, Geometry } from "./geometry.js";
import { normalMatrix, type Matrix4 } from "./transformMatrix.js";

/**
 * `geometry` with every point moved by `m` and every `N` turned by its normal matrix,
 * keeping its length; with `selection`, only the selected points and the selected
 * rows' `N` of each class.
 */
export function transformGeometry(geometry: Geometry, m: Matrix4, selection?: ElementSelection): Geometry {
  const n = normalMatrix(m);
  const pointAttributes = new Map(geometry.points.attributes);
  const p = geometry.points.attributes.get("P");
  if (p !== undefined && p.type === "vector") pointAttributes.set("P", transformPositions(p, m, selection?.points));
  transformNormals(pointAttributes, n, selection?.points);
  return {
    ...geometry,
    points: { ...geometry.points, attributes: pointAttributes },
    vertices: withNormalsTransformed(geometry.vertices, n, selection?.vertices),
    primitives: withNormalsTransformed(geometry.primitives, n, selection?.primitives),
  };
}

/** A new `vector` column: each row `p * m`, row vectors; with `only`, just the rows marked 1. */
export function transformPositions(p: FloatAttribute, m: Matrix4, only?: Uint8Array): FloatAttribute {
  const values = only === undefined ? new Float32Array(p.values.length) : p.values.slice();
  const m0 = m[0] as number, m1 = m[1] as number, m2 = m[2] as number;
  const m4 = m[4] as number, m5 = m[5] as number, m6 = m[6] as number;
  const m8 = m[8] as number, m9 = m[9] as number, m10 = m[10] as number;
  const m12 = m[12] as number, m13 = m[13] as number, m14 = m[14] as number;
  for (let i = 0; i < values.length; i += 3) {
    if (only !== undefined && only[i / 3] !== 1) continue;
    const x = p.values[i] as number;
    const y = p.values[i + 1] as number;
    const z = p.values[i + 2] as number;
    values[i] = x * m0 + y * m4 + z * m8 + m12;
    values[i + 1] = x * m1 + y * m5 + z * m9 + m13;
    values[i + 2] = x * m2 + y * m6 + z * m10 + m14;
  }
  return { ...p, values };
}

function withNormalsTransformed(table: ElementTable, n: readonly number[], only: Uint8Array | undefined): ElementTable {
  const normal = table.attributes.get("N");
  if (normal === undefined || normal.type !== "vector") return table;
  const attributes = new Map(table.attributes);
  transformNormals(attributes, n, only);
  return { ...table, attributes };
}

function transformNormals(attributes: Map<string, Attribute>, n: readonly number[], only: Uint8Array | undefined): void {
  const normal = attributes.get("N");
  if (normal === undefined || normal.type !== "vector") return;
  const values = only === undefined ? new Float32Array(normal.values.length) : normal.values.slice();
  for (let i = 0; i < values.length; i += 3) {
    if (only !== undefined && only[i / 3] !== 1) continue;
    const x = normal.values[i] as number;
    const y = normal.values[i + 1] as number;
    const z = normal.values[i + 2] as number;
    const nx = x * (n[0] as number) + y * (n[3] as number) + z * (n[6] as number);
    const ny = x * (n[1] as number) + y * (n[4] as number) + z * (n[7] as number);
    const nz = x * (n[2] as number) + y * (n[5] as number) + z * (n[8] as number);
    const length = Math.hypot(nx, ny, nz);
    const scale = length === 0 ? 0 : Math.hypot(x, y, z) / length;
    values[i] = nx * scale;
    values[i + 1] = ny * scale;
    values[i + 2] = nz * scale;
  }
  attributes.set("N", { ...normal, values });
}
