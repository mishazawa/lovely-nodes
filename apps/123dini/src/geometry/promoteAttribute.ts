// Attribute Promote: an attribute moved to another class. Each new row gathers the
// old rows it is made of (a primitive its vertices' points, a point the primitives
// whose vertices use it, the detail every row, a vertex its point or primitive) and
// combines them by a method. Rows that gather nothing get the attribute's default.
import { createAttribute, type Attribute } from "./attribute.js";
import { attributeSize } from "./attributeType.js";
import type { ElementClass } from "./elementClass.js";
import { elementCount, getAttribute, type Geometry } from "./geometry.js";
import { createStringInterner } from "./stringTable.js";
import { withAttribute, withoutAttribute } from "./withAttribute.js";

/** How the gathered rows become one: Houdini's promotion methods. */
export type PromoteMethod = "average" | "min" | "max" | "sum" | "first" | "last";

/** For every row of `to`, the rows of `from` it gathers. */
export function gatheredRows(geometry: Geometry, from: ElementClass, to: ElementClass): number[][] {
  const out: number[][] = Array.from({ length: elementCount(geometry, to) }, () => []);
  const fromCount = elementCount(geometry, from);
  if (to === "detail") {
    for (let row = 0; row < fromCount; row++) out[0]?.push(row);
    return out;
  }
  if (from === "detail") {
    for (const rows of out) rows.push(0);
    return out;
  }
  // Every vertex ties a point to a primitive: walk them once.
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    for (let v = geometry.primStart[prim] as number; v < (geometry.primStart[prim + 1] as number); v++) {
      const ids: Record<Exclude<ElementClass, "detail">, number> = { point: geometry.vertexPoint[v] as number, vertex: v, primitive: prim };
      out[ids[to]]?.push(ids[from]);
    }
  }
  if (from === to) for (let row = 0; row < out.length; row++) out[row] = [row];
  return out;
}

/**
 * The attribute `name` of `from` written to `to` as `newName` (`name` when empty),
 * combined by `method`; the original is removed when `deleteOriginal`. Strings take
 * the first or last value only (other methods take the first). Undefined when `from`
 * has no attribute `name`.
 */
export function promoteAttribute(
  geometry: Geometry,
  options: { readonly name: string; readonly from: ElementClass; readonly to: ElementClass; readonly method: PromoteMethod; readonly newName?: string; readonly deleteOriginal: boolean },
): Geometry | undefined {
  const source = getAttribute(geometry, options.from, options.name);
  if (source === undefined) return undefined;
  const gathered = gatheredRows(geometry, options.from, options.to);
  const promoted = combine(source, gathered, options.method);
  const newName = options.newName === undefined || options.newName === "" ? options.name : options.newName;
  let out = geometry;
  if (options.deleteOriginal && !(options.from === "point" && options.name === "P")) out = withoutAttribute(out, options.from, options.name);
  return withAttribute(out, options.to, newName, promoted);
}

function combine(source: Attribute, gathered: readonly number[][], method: PromoteMethod): Attribute {
  const rows = gathered.length;
  if (source.type === "string") {
    const interner = createStringInterner();
    interner.intern(source.default);
    const indices = new Int32Array(rows);
    for (let row = 0; row < rows; row++) {
      const list = gathered[row] as number[];
      if (list.length === 0) continue;
      const pick = (method === "last" ? list[list.length - 1] : list[0]) as number;
      indices[row] = interner.intern(source.strings[source.indices[pick] as number] ?? "");
    }
    return { type: "string", size: 1, indices, strings: interner.strings(), default: source.default };
  }
  const size = source.type === "int" ? 1 : attributeSize(source.type);
  const read = (row: number, c: number) => source.values[row * size + c] as number;
  const fallback = source.type === "int" ? [source.default] : source.default;
  const values: number[] = [];
  for (let row = 0; row < rows; row++) {
    const list = gathered[row] as number[];
    for (let c = 0; c < size; c++) values.push(list.length === 0 ? (fallback[c] ?? 0) : reduce(list, (r) => read(r, c), method));
  }
  if (source.type === "int") {
    const out = createAttribute("int", rows, source.default);
    for (let row = 0; row < rows; row++) out.values[row] = Math.round(values[row] as number);
    return out;
  }
  const out = createAttribute(source.type, rows, source.default);
  out.values.set(values);
  return out;
}

function reduce(rows: readonly number[], value: (row: number) => number, method: PromoteMethod): number {
  if (method === "first") return value(rows[0] as number);
  if (method === "last") return value(rows[rows.length - 1] as number);
  let total = method === "min" ? Infinity : method === "max" ? -Infinity : 0;
  for (const row of rows) {
    const v = value(row);
    if (method === "min") total = Math.min(total, v);
    else if (method === "max") total = Math.max(total, v);
    else total += v;
  }
  return method === "average" ? total / rows.length : total;
}

