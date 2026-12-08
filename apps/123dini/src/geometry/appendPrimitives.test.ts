import { describe, expect, it } from "vitest";
import { appendPrimitives } from "./appendPrimitives.js";
import { readAttributeRow } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";

function triangle() {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]],
    polygons: [[0, 1, 2], [1, 3, 2]],
    vertexAttributes: { uv: { type: "float", values: [1, 2, 3, 4, 5, 6], default: -1 } },
    primitiveAttributes: { id: { type: "int", values: [7, 8], default: 99 } },
    groups: { vertex: { first: [0] }, primitive: { second: [1] } },
  });
}

describe("appendPrimitives", () => {
  it("adds new primitives with their vertices after the existing ones", () => {
    const g = triangle();
    const next = appendPrimitives(g, 1, [2, 2, 2], [0, 1, 3]);
    expect(checkGeometry(next)).toEqual([]);
    expect(next.primitives.count).toBe(3);
    expect([...next.primStart]).toEqual([0, 3, 6, 9]);
    expect([...next.vertexPoint]).toEqual([0, 1, 2, 1, 3, 2, 0, 1, 3]);
    const id = next.primitives.attributes.get("id")!;
    expect([0, 1, 2].map((r) => readAttributeRow(id, r))).toEqual([7, 8, 99]);
    expect([...next.primitives.groups.get("second")!]).toEqual([0, 1, 0]);
    const uv = next.vertices.attributes.get("uv")!;
    expect(Array.from({ length: 9 }, (_, r) => readAttributeRow(uv, r))).toEqual([[1], [2], [3], [4], [5], [6], [-1], [-1], [-1]]);
  });

  it("a vertex added to an existing primitive renumbers the later vertices, which keep their values", () => {
    const g = triangle();
    const next = appendPrimitives(g, 0, [0], [3]);
    expect(checkGeometry(next)).toEqual([]);
    expect([...next.primStart]).toEqual([0, 4, 7]);
    expect([...next.vertexPoint]).toEqual([0, 1, 2, 3, 1, 3, 2]);
    const uv = next.vertices.attributes.get("uv")!;
    expect(Array.from({ length: 7 }, (_, r) => readAttributeRow(uv, r))).toEqual([[1], [2], [3], [-1], [4], [5], [6]]);
    expect([...next.vertices.groups.get("first")!]).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(next.primitives).toBe(g.primitives);
  });

  it("empty new primitives share the vertices; nothing to add gives the input", () => {
    const g = triangle();
    const next = appendPrimitives(g, 2, [], []);
    expect(checkGeometry(next)).toEqual([]);
    expect([...next.primStart]).toEqual([0, 3, 6, 6, 6]);
    expect(next.vertices).toBe(g.vertices);
    expect(next.vertexPoint).toBe(g.vertexPoint);
    expect(appendPrimitives(g, 0, [], [])).toBe(g);
  });

  it("leaves the input alone and refuses missing elements", () => {
    const g = triangle();
    appendPrimitives(g, 1, [2], [0]);
    expect([...g.primStart]).toEqual([0, 3, 6]);
    expect(g.vertices.count).toBe(6);
    expect(() => appendPrimitives(g, 0, [2], [0])).toThrow();
    expect(() => appendPrimitives(g, 0, [0], [4])).toThrow();
    expect(() => appendPrimitives(g, 0, [0], [])).toThrow();
  });
});
