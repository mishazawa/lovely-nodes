// Rebuilding a table from blends of its rows: the new row i lies `t[i]` of the way from
// old row `a[i]` to old row `b[i]`. Float-family attributes are interpolated; ints,
// strings and group membership come from the nearer of the two rows. With a = b (or
// t = 0) the row is a plain copy. Always allocates new columns.
import type { Attribute } from "./attribute.js";
import type { ElementTable } from "./geometry.js";

/** A new table of `a.length` rows, each the blend of old rows `a[i]` and `b[i]` at `t[i]`. */
export function blendTable(table: ElementTable, a: Int32Array, b: Int32Array, t: Float32Array): ElementTable {
  const nearer = new Int32Array(a.length);
  for (let row = 0; row < a.length; row++) nearer[row] = (t[row] as number) < 0.5 ? (a[row] as number) : (b[row] as number);
  const attributes = new Map<string, Attribute>();
  for (const [name, attribute] of table.attributes) attributes.set(name, blendAttribute(attribute, a, b, t, nearer));
  const groups = new Map<string, Uint8Array>();
  for (const [name, membership] of table.groups) {
    const out = new Uint8Array(a.length);
    for (let row = 0; row < a.length; row++) out[row] = membership[nearer[row] as number] as number;
    groups.set(name, out);
  }
  return { count: a.length, attributes, groups };
}

function blendAttribute(attribute: Attribute, a: Int32Array, b: Int32Array, t: Float32Array, nearer: Int32Array): Attribute {
  const count = a.length;
  if (attribute.type === "string") {
    const indices = new Int32Array(count);
    for (let row = 0; row < count; row++) indices[row] = attribute.indices[nearer[row] as number] as number;
    return { ...attribute, indices };
  }
  if (attribute.type === "int") {
    const values = new Int32Array(count);
    for (let row = 0; row < count; row++) values[row] = attribute.values[nearer[row] as number] as number;
    return { ...attribute, values };
  }
  const size = attribute.size;
  const values = new Float32Array(count * size);
  for (let row = 0; row < count; row++) {
    const from = (a[row] as number) * size;
    const to = (b[row] as number) * size;
    const k = t[row] as number;
    for (let c = 0; c < size; c++) {
      const x = attribute.values[from + c] as number;
      values[row * size + c] = x + ((attribute.values[to + c] as number) - x) * k;
    }
  }
  return { ...attribute, values };
}
