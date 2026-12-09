import { describe, expect, it } from "vitest";
import { arrayOf, componentCount, FLOAT, INT, typeEquals, typeFromName, typeName, VECTOR, VECTOR4, type StructType } from "./types.js";

describe("types", () => {
  it("aliases resolve to the core types", () => {
    expect(typeFromName("point")).toBe(VECTOR);
    expect(typeFromName("normal")).toBe(VECTOR);
    expect(typeFromName("color")).toBe(VECTOR);
    expect(typeFromName("hpoint")).toBe(VECTOR4);
    expect(typeFromName("integer")).toBe(INT);
    expect(typeFromName("bsdf")).toBeUndefined();
    expect(typeFromName("constructor")).toBeUndefined();
  });

  it("equality is structural; structs by name", () => {
    const a: StructType = { type: "struct", name: "a", fields: [{ name: "x", valueType: FLOAT }] };
    expect(typeEquals(arrayOf(FLOAT), arrayOf(FLOAT))).toBe(true);
    expect(typeEquals(arrayOf(FLOAT), arrayOf(INT))).toBe(false);
    expect(typeEquals(a, { ...a, fields: [] })).toBe(true);
    expect(typeEquals(FLOAT, INT)).toBe(false);
  });

  it("names for messages", () => {
    expect(typeName(arrayOf(VECTOR))).toBe("vector[]");
    expect(typeName({ type: "struct", name: "pt", fields: [] })).toBe("struct pt");
    expect(typeName({ type: "matrix3" })).toBe("matrix3");
  });

  it("component counts", () => {
    expect([componentCount(FLOAT), componentCount(VECTOR4), componentCount({ type: "matrix3" }), componentCount({ type: "string" })]).toEqual([1, 4, 9, 0]);
  });
});
