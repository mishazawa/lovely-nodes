// Interning strings into the table of unique strings a string attribute indexes.

/** Builds a table of unique strings one value at a time. */
export type StringInterner = {
  /** The index of `value` in the table, adding it at the end if it is new. */
  readonly intern: (value: string) => number;
  /** The table so far. A copy: later interning does not change it. */
  readonly strings: () => readonly string[];
};

/** An interner that starts from `initial` (assumed unique) and keeps its indices. */
export function createStringInterner(initial: readonly string[] = []): StringInterner {
  const table: string[] = [...initial];
  const lookup = new Map<string, number>();
  for (let i = 0; i < table.length; i++) {
    const value = table[i] as string;
    if (!lookup.has(value)) lookup.set(value, i);
  }
  return {
    intern(value) {
      const found = lookup.get(value);
      if (found !== undefined) return found;
      const index = table.length;
      table.push(value);
      lookup.set(value, index);
      return index;
    },
    strings: () => [...table],
  };
}

/** The unique strings of `values` in order of first appearance, and each value's index into them. */
export function internStrings(values: readonly string[]): { strings: readonly string[]; indices: Int32Array } {
  const interner = createStringInterner();
  const indices = new Int32Array(values.length);
  for (let i = 0; i < values.length; i++) indices[i] = interner.intern(values[i] as string);
  return { strings: interner.strings(), indices };
}
