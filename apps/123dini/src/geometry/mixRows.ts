// Rebuilding a table from weighted mixes of its rows: new row i is the sum of old rows
// `sources[k]` times `weights[k]` for k from `offsets[i]` to `offsets[i + 1]`. Float-family
// attributes are mixed; ints, strings and group membership come from the row of the
// largest weight (the first of equal ones). Always allocates new columns.
import type { Attribute } from "./attribute.js";
import type { ElementTable } from "./geometry.js";

/** Per new row, its old rows and their weights, in CSR form. */
export type RowMix = {
  readonly offsets: Int32Array;
  readonly sources: Int32Array;
  readonly weights: Float64Array;
};

/** A new table of `mix.offsets.length - 1` rows, each a weighted mix of old rows. */
export function mixTable(table: ElementTable, mix: RowMix): ElementTable {
  const count = mix.offsets.length - 1;
  const main = new Int32Array(count);
  for (let row = 0; row < count; row++) {
    let best = -1;
    let bestWeight = -Infinity;
    for (let k = mix.offsets[row] as number; k < (mix.offsets[row + 1] as number); k++) {
      if ((mix.weights[k] as number) > bestWeight) {
        bestWeight = mix.weights[k] as number;
        best = mix.sources[k] as number;
      }
    }
    main[row] = best;
  }
  const attributes = new Map<string, Attribute>();
  for (const [name, attribute] of table.attributes) attributes.set(name, mixAttribute(attribute, mix, main));
  const groups = new Map<string, Uint8Array>();
  for (const [name, membership] of table.groups) {
    const out = new Uint8Array(count);
    for (let row = 0; row < count; row++) out[row] = (main[row] as number) < 0 ? 0 : (membership[main[row] as number] as number);
    groups.set(name, out);
  }
  return { count, attributes, groups };
}

function mixAttribute(attribute: Attribute, mix: RowMix, main: Int32Array): Attribute {
  const count = main.length;
  if (attribute.type === "string") {
    const indices = new Int32Array(count);
    for (let row = 0; row < count; row++) indices[row] = attribute.indices[main[row] as number] as number;
    return { ...attribute, indices };
  }
  if (attribute.type === "int") {
    const values = new Int32Array(count);
    for (let row = 0; row < count; row++) values[row] = attribute.values[main[row] as number] as number;
    return { ...attribute, values };
  }
  const size = attribute.size;
  const values = new Float32Array(count * size);
  for (let row = 0; row < count; row++) {
    for (let k = mix.offsets[row] as number; k < (mix.offsets[row + 1] as number); k++) {
      const from = (mix.sources[k] as number) * size;
      const w = mix.weights[k] as number;
      for (let c = 0; c < size; c++) values[row * size + c] = (values[row * size + c] as number) + w * (attribute.values[from + c] as number);
    }
  }
  return { ...attribute, values };
}

/** Builds a RowMix row by row. */
export function rowMixBuilder(): { add(row: ReadonlyMap<number, number>): number; peek(row: number): Map<number, number>; build(): RowMix } {
  const offsets: number[] = [0];
  const sources: number[] = [];
  const weights: number[] = [];
  return {
    add(row) {
      for (const [source, weight] of row) {
        sources.push(source);
        weights.push(weight);
      }
      offsets.push(sources.length);
      return offsets.length - 2;
    },
    peek(row) {
      const out = new Map<number, number>();
      for (let k = offsets[row] as number; k < (offsets[row + 1] as number); k++) out.set(sources[k] as number, weights[k] as number);
      return out;
    },
    build: () => ({ offsets: Int32Array.from(offsets), sources: Int32Array.from(sources), weights: Float64Array.from(weights) }),
  };
}
