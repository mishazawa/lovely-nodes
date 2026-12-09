import { describe, expect, it } from "vitest";
import {
  attributeFromRows,
  attributeRowCount,
  createAttribute,
  readAttributeRow,
  typeDefault,
  writeAttributeRow,
} from "./attribute.js";
import { ATTRIBUTE_TYPES, attributeSize } from "./attributeType.js";

describe("createAttribute", () => {
  it("fills every row of every type with the type's default", () => {
    for (const type of ATTRIBUTE_TYPES) {
      const attribute = createAttribute(type, 3);
      expect(attribute.type).toBe(type);
      expect(attribute.size).toBe(attributeSize(type));
      expect(attributeRowCount(attribute)).toBe(3);
      expect(attribute.default).toEqual(typeDefault(type));
      for (let row = 0; row < 3; row++) expect(readAttributeRow(attribute, row)).toEqual(typeDefault(type));
    }
  });

  it("uses typed arrays of size × rows", () => {
    const matrix = createAttribute("matrix", 2);
    expect(matrix.values).toBeInstanceOf(Float32Array);
    expect(matrix.values.length).toBe(32);
    expect(createAttribute("int", 2).values).toBeInstanceOf(Int32Array);
    expect(createAttribute("string", 2).indices).toBeInstanceOf(Int32Array);
  });

  it("fills rows with a given default", () => {
    const color = createAttribute("vector", 2, [1, 0.5, 0]);
    expect([...color.values]).toEqual([1, 0.5, 0, 1, 0.5, 0]);
    expect(color.default).toEqual([1, 0.5, 0]);
    const id = createAttribute("int", 2, 7);
    expect([...id.values]).toEqual([7, 7]);
    const name = createAttribute("string", 2, "piece");
    expect(name.strings).toEqual(["piece"]);
    expect(readAttributeRow(name, 1)).toBe("piece");
  });

  it("does not keep a reference to the given default", () => {
    const fallback = [1, 2, 3];
    const attribute = createAttribute("vector", 1, fallback);
    fallback[0] = 99;
    expect(attribute.default).toEqual([1, 2, 3]);
  });

  it("makes empty columns", () => {
    expect(attributeRowCount(createAttribute("vector", 0))).toBe(0);
    expect(attributeRowCount(createAttribute("string", 0))).toBe(0);
  });

  it("rejects a default of the wrong shape", () => {
    expect(() => createAttribute("vector", 1, [1, 2])).toThrow();
    expect(() => createAttribute("int", 1, "x")).toThrow();
    expect(() => createAttribute("string", 1, 3)).toThrow();
  });
});

describe("attributeFromRows", () => {
  it("builds float, int and string columns from per-row values", () => {
    const uv = attributeFromRows("vector2", [
      [0, 1],
      [0.5, 0.25],
    ]);
    expect(uv.type).toBe("vector2");
    expect(readAttributeRow(uv, 1)).toEqual([0.5, 0.25]);
    expect(readAttributeRow(attributeFromRows("float", [2, 3]), 1)).toEqual([3]);
    expect(readAttributeRow(attributeFromRows("int", [4, 5]), 0)).toBe(4);
    const name = attributeFromRows("string", ["a", "b", "a"]);
    expect(name.type === "string" && name.strings).toEqual(["a", "b"]);
    expect(readAttributeRow(name, 2)).toBe("a");
  });

  it("does not change its inputs", () => {
    const rows = [
      [1, 2, 3],
      [4, 5, 6],
    ];
    attributeFromRows("vector", rows);
    expect(rows).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
  });

  it("rejects rows of the wrong shape", () => {
    expect(() => attributeFromRows("vector", [[1, 2]])).toThrow();
    expect(() => attributeFromRows("string", [1])).toThrow();
  });
});

describe("readAttributeRow / writeAttributeRow", () => {
  it("round-trips one row without touching the others", () => {
    const m = createAttribute("matrix3", 2);
    const value = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    writeAttributeRow(m, 1, value);
    expect(readAttributeRow(m, 1)).toEqual(value);
    expect(readAttributeRow(m, 0)).toEqual(new Array(9).fill(0));
  });

  it("truncates int writes to 32-bit integers", () => {
    const i = createAttribute("int", 1);
    writeAttributeRow(i, 0, 2.7);
    expect(readAttributeRow(i, 0)).toBe(2);
  });

  it("returns a copy, not a view, for float rows", () => {
    const p = createAttribute("vector", 1);
    const read = readAttributeRow(p, 0);
    read[0] = 5;
    expect(p.values[0]).toBe(0);
  });

  it("refuses to write a string column in place", () => {
    expect(() => writeAttributeRow(createAttribute("string", 1), 0, "x")).toThrow();
  });
});
