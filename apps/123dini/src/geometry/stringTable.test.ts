import { describe, expect, it } from "vitest";
import { createStringInterner, internStrings } from "./stringTable.js";

describe("internStrings", () => {
  it("keeps unique strings in order of first appearance", () => {
    const { strings, indices } = internStrings(["a", "b", "a", "", "b"]);
    expect(strings).toEqual(["a", "b", ""]);
    expect([...indices]).toEqual([0, 1, 0, 2, 1]);
  });

  it("handles no values", () => {
    const { strings, indices } = internStrings([]);
    expect(strings).toEqual([]);
    expect(indices.length).toBe(0);
  });
});

describe("createStringInterner", () => {
  it("keeps the indices of the initial table and appends new strings", () => {
    const interner = createStringInterner(["x", "y"]);
    expect(interner.intern("y")).toBe(1);
    expect(interner.intern("z")).toBe(2);
    expect(interner.intern("z")).toBe(2);
    expect(interner.strings()).toEqual(["x", "y", "z"]);
  });

  it("does not change the initial table or earlier snapshots", () => {
    const initial = ["x"];
    const interner = createStringInterner(initial);
    const before = interner.strings();
    interner.intern("new");
    expect(initial).toEqual(["x"]);
    expect(before).toEqual(["x"]);
  });
});
