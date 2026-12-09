import { describe, expect, it } from "vitest";
import { aget, aset, aslice, aslot, copy, fromfloats, fromrows, sliceIndexes, torows, zeroOfTag } from "./runtime-arrays.js";

describe("array helpers", () => {
  it("zeroOfTag makes a new zero each time", () => {
    expect(zeroOfTag("int")).toBe(0);
    expect(zeroOfTag("string")).toBe("");
    expect(zeroOfTag("vector")).toEqual([0, 0, 0]);
    expect(zeroOfTag("matrix2")).toEqual([0, 0, 0, 0]);
    expect(zeroOfTag("float[]")).toEqual([]);
    expect(zeroOfTag("dict")).not.toBe(zeroOfTag("dict"));
  });

  it("aget: negative from the end, out of range the zero", () => {
    const a = [1, 2, 3];
    expect([aget(a, 0, "int"), aget(a, -1, "int"), aget(a, 3, "int"), aget(a, -4, "int")]).toEqual([1, 3, 0, 0]);
  });

  it("aset grows with zeros, counts negatives from the end, ignores before the start", () => {
    const a: unknown[] = [1];
    aset(a, 3, 9, "int");
    expect(a).toEqual([1, 0, 0, 9]);
    aset(a, -1, 7, "int");
    expect(a).toEqual([1, 0, 0, 7]);
    aset(a, -5, 7, "int");
    expect(a).toEqual([1, 0, 0, 7]);
  });

  it("aslot gives the element to change in place, growing with distinct zeros", () => {
    const a: unknown[] = [];
    const slot = aslot(a, 1, "dict");
    expect(a).toHaveLength(2);
    expect(a[1]).toBe(slot);
    expect(a[0]).not.toBe(a[1]);
  });

  it("copy copies arrays, dicts in arrays, and dicts", () => {
    const inner = new Map([["k", { type: "int", value: 1 }]]);
    const a = [inner];
    const b = copy(a);
    expect(b).not.toBe(a);
    expect(b[0]).not.toBe(inner);
    expect(b[0]).toEqual(inner);
    expect(copy(inner)).not.toBe(inner);
    expect(copy(3)).toBe(3);
  });

  it("sliceIndexes follows Python", () => {
    expect(sliceIndexes(6, null, null, -1)).toEqual([5, 4, 3, 2, 1, 0]);
    expect(sliceIndexes(6, 1, null, 2)).toEqual([1, 3, 5]);
    expect(sliceIndexes(6, -2, null, null)).toEqual([4, 5]);
    expect(sliceIndexes(6, 10, -10, -1)).toEqual([5, 4, 3, 2, 1, 0]);
    expect(sliceIndexes(6, 0, 3, 0)).toEqual([]);
    expect(sliceIndexes(0, null, null, -1)).toEqual([]);
  });

  it("aslice", () => {
    expect(aslice([0, 1, 2, 3], -3, -1, null)).toEqual([1, 2]);
    expect(aslice([0, 1, 2, 3], null, null, -2)).toEqual([3, 1]);
  });

  it("fromfloats repeats the last member; fromrows the last row", () => {
    expect(fromfloats([1, 2], 3)).toEqual([1, 2, 2]);
    expect(fromfloats([], 2)).toEqual([0, 0]);
    expect(fromfloats([1, 2, 3, 4], 2)).toEqual([1, 2]);
    expect(fromrows([[1, 2]], 2)).toEqual([1, 2, 1, 2]);
    expect(fromrows([], 2)).toEqual([0, 0, 0, 0]);
    expect(torows([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]);
  });
});
