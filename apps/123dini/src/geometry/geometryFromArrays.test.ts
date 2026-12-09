import { describe, expect, it } from "vitest";
import { readAttributeRow } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { getAttribute, getGroup, positions } from "./geometry.js";
import { geometryFromArrays, type GeometryArrays } from "./geometryFromArrays.js";

const twoTriangles: GeometryArrays = {
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
  ],
  polygons: [
    [0, 1, 2],
    [0, 2, 3],
  ],
  pointAttributes: { Cd: { type: "vector", values: [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]] } },
  vertexAttributes: { uv: { type: "vector2", values: [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] } },
  primitiveAttributes: { id: { type: "int", values: [10, 20], default: -1 } },
  detailAttributes: { label: { type: "string", values: ["shape"] } },
  groups: { primitive: { second: [1] }, vertex: { corners: [0, 3] } },
};

describe("geometryFromArrays", () => {
  it("builds counts and CSR topology", () => {
    const g = geometryFromArrays(twoTriangles);
    expect(g.points.count).toBe(4);
    expect(g.vertices.count).toBe(6);
    expect(g.primitives.count).toBe(2);
    expect(g.detail.count).toBe(1);
    expect([...g.vertexPoint]).toEqual([0, 1, 2, 0, 2, 3]);
    expect([...g.primStart]).toEqual([0, 3, 6]);
    expect(checkGeometry(g)).toEqual([]);
  });

  it("stores P and the given attributes", () => {
    const g = geometryFromArrays(twoTriangles);
    expect(readAttributeRow(positions(g), 2)).toEqual([1, 1, 0]);
    const cd = getAttribute(g, "point", "Cd");
    expect(cd !== undefined && readAttributeRow(cd, 3)).toEqual([1, 1, 1]);
    const uv = getAttribute(g, "vertex", "uv");
    expect(uv !== undefined && readAttributeRow(uv, 5)).toEqual([0, 1]);
    const id = getAttribute(g, "primitive", "id");
    expect(id?.default).toBe(-1);
    expect(id !== undefined && readAttributeRow(id, 1)).toBe(20);
    const label = getAttribute(g, "detail", "label");
    expect(label !== undefined && readAttributeRow(label, 0)).toBe("shape");
    expect([...g.points.attributes.keys()]).toEqual(["P", "Cd"]);
  });

  it("builds groups as 0/1 bytes per row", () => {
    const g = geometryFromArrays(twoTriangles);
    expect([...(getGroup(g, "primitive", "second") ?? [])]).toEqual([0, 1]);
    expect([...(getGroup(g, "vertex", "corners") ?? [])]).toEqual([1, 0, 0, 1, 0, 0]);
    expect(g.points.groups.size).toBe(0);
  });

  it("does not change its input", () => {
    const before = JSON.stringify(twoTriangles);
    geometryFromArrays(twoTriangles);
    expect(JSON.stringify(twoTriangles)).toBe(before);
  });

  it("builds points with no polygons", () => {
    const g = geometryFromArrays({ points: [[1, 2, 3]] });
    expect(g.vertices.count).toBe(0);
    expect([...g.primStart]).toEqual([0]);
    expect(checkGeometry(g)).toEqual([]);
  });

  it("rejects broken input", () => {
    expect(() => geometryFromArrays({ points: [[0, 0, 0]], polygons: [[0, 1]] })).toThrow();
    expect(() => geometryFromArrays({ points: [[0, 0]] })).toThrow();
    expect(() =>
      geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { P: { type: "vector", values: [[0, 0, 0]] } } }),
    ).toThrow();
    expect(() =>
      geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { a: { type: "float", values: [1, 2] } } }),
    ).toThrow();
    expect(() => geometryFromArrays({ points: [[0, 0, 0]], groups: { point: { g: [3] } } })).toThrow();
  });
});
