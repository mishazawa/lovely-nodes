import { describe, expect, it } from "vitest";
import { ATTRIBUTE_TYPES, attributeSize, isFloatAttributeType } from "./attributeType.js";

describe("attributeSize", () => {
  it("gives the per-row size of every type", () => {
    const sizes = ATTRIBUTE_TYPES.map((type) => [type, attributeSize(type)]);
    expect(Object.fromEntries(sizes)).toEqual({
      float: 1,
      vector2: 2,
      vector: 3,
      vector4: 4,
      matrix2: 4,
      matrix3: 9,
      matrix: 16,
      int: 1,
      string: 1,
    });
  });
});

describe("isFloatAttributeType", () => {
  it("is true for the float family only", () => {
    expect(ATTRIBUTE_TYPES.filter(isFloatAttributeType)).toEqual([
      "float",
      "vector2",
      "vector",
      "vector4",
      "matrix2",
      "matrix3",
      "matrix",
    ]);
  });
});
