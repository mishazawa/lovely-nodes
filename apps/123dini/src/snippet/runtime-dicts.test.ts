import { describe, expect, it } from "vitest";
import { dget, dset, type Dict } from "./runtime-dicts.js";

describe("dict helpers", () => {
  const d: Dict = new Map();
  dset(d, "i", "int", 3);
  dset(d, "f", "float", -2.5);
  dset(d, "v", "vector", [1, 2, 3]);
  dset(d, "m", "matrix2", [1, 2, 3, 4]);
  dset(d, "a", "float[]", [1.5, -2.5]);
  dset(d, "s", "string", "x");

  it("reads a value as stored", () => {
    expect(dget(d, "v", "vector")).toEqual([1, 2, 3]);
    expect(dget(d, "s", "string")).toBe("x");
  });

  it("a missing key gives the zero", () => {
    expect(dget(d, "nope", "vector2")).toEqual([0, 0]);
    expect(dget(d, "nope", "dict")).toEqual(new Map());
  });

  it("converts where possible", () => {
    expect(dget(d, "f", "int")).toBe(-2);
    expect(dget(d, "i", "float")).toBe(3);
    expect(dget(d, "i", "vector2")).toEqual([3, 3]);
    expect(dget(d, "i", "matrix2")).toEqual([3, 0, 0, 3]);
    expect(dget(d, "v", "vector4")).toEqual([1, 2, 3, 1]);
    expect(dget(d, "v", "vector2")).toEqual([1, 2]);
    expect(dget(d, "m", "matrix3")).toEqual([1, 2, 0, 3, 4, 0, 0, 0, 1]);
    expect(dget(d, "a", "int[]")).toEqual([1, -2]);
  });

  it("otherwise gives the zero", () => {
    expect(dget(d, "s", "int")).toBe(0);
    expect(dget(d, "v", "float")).toBe(0);
    expect(dget(d, "a", "string[]")).toEqual([]);
    expect(dget(d, "v", "matrix2")).toEqual([0, 0, 0, 0]);
  });
});
