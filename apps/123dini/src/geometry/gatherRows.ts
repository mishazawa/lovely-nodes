// Rebuilding a table row by row: the new table's row i is a copy of the old
// table's row `sources[i]`, or a new row (every attribute's default, in no group)
// where `sources[i]` is -1. One primitive for growing a table, copying elements,
// reordering and compacting after a removal. Always allocates new columns.
import type { Attribute } from "./attribute.js";
import type { ElementTable } from "./geometry.js";

/** A new table of `sources.length` rows; row i copies old row `sources[i]`, or is a new row where it is -1. */
export function gatherTable(table: ElementTable, sources: Int32Array): ElementTable {
  const attributes = new Map<string, Attribute>();
  for (const [name, attribute] of table.attributes) attributes.set(name, gatherAttribute(attribute, sources));
  const groups = new Map<string, Uint8Array>();
  for (const [name, membership] of table.groups) groups.set(name, gatherGroup(membership, sources));
  return { count: sources.length, attributes, groups };
}

/** A new column of `sources.length` rows; row i copies row `sources[i]`, or is the default where it is -1. */
export function gatherAttribute(attribute: Attribute, sources: Int32Array): Attribute {
  const count = sources.length;
  if (attribute.type === "string") {
    let strings = attribute.strings;
    let defaultIndex = strings.indexOf(attribute.default);
    const indices = new Int32Array(count);
    for (let row = 0; row < count; row++) {
      const source = sources[row] as number;
      if (source >= 0) {
        indices[row] = attribute.indices[source] as number;
        continue;
      }
      if (defaultIndex < 0) {
        defaultIndex = strings.length;
        strings = [...strings, attribute.default];
      }
      indices[row] = defaultIndex;
    }
    return { ...attribute, indices, strings };
  }
  if (attribute.type === "int") {
    const values = new Int32Array(count);
    for (let row = 0; row < count; row++) {
      const source = sources[row] as number;
      values[row] = source >= 0 ? (attribute.values[source] as number) : attribute.default;
    }
    return { ...attribute, values };
  }
  const size = attribute.size;
  const values = new Float32Array(count * size);
  for (let row = 0; row < count; row++) {
    const source = sources[row] as number;
    for (let c = 0; c < size; c++) {
      values[row * size + c] = source >= 0 ? (attribute.values[source * size + c] as number) : (attribute.default[c] as number);
    }
  }
  return { ...attribute, values };
}

/** A new group column; row i copies membership of row `sources[i]`, or is 0 where it is -1. */
export function gatherGroup(membership: Uint8Array, sources: Int32Array): Uint8Array {
  const result = new Uint8Array(sources.length);
  for (let row = 0; row < sources.length; row++) {
    const source = sources[row] as number;
    if (source >= 0) result[row] = membership[source] as number;
  }
  return result;
}

/** `0, 1, …, count - 1` followed by `extra` entries of -1: keep every row, add `extra` new ones. */
export function keepRowsAndAdd(count: number, extra: number): Int32Array {
  const sources = new Int32Array(count + extra).fill(-1);
  for (let row = 0; row < count; row++) sources[row] = row;
  return sources;
}
