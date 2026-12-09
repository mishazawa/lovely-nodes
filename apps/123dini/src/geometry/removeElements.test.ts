import { describe, expect, it } from "vitest";
import { readAttributeRow } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { removeElements } from "./removeElements.js";

function twoQuads() {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]],
    polygons: [[0, 1, 4, 3], [1, 2, 5, 4]],
    pointAttributes: { id: { type: "int", values: [0, 1, 2, 3, 4, 5] } },
    vertexAttributes: { v: { type: "int", values: [0, 1, 2, 3, 4, 5, 6, 7] } },
    primitiveAttributes: { name: { type: "string", values: ["left", "right"] } },
    groups: { point: { top: [3, 4, 5] }, primitive: { r: [1] }, vertex: { even: [0, 2, 4, 6] } },
  });
}

function column(table: { count: number; attributes: ReadonlyMap<string, Parameters<typeof readAttributeRow>[0]> }, name: string): unknown[] {
  const attribute = table.attributes.get(name)!;
  return Array.from({ length: table.count }, (_, row) => readAttributeRow(attribute, row));
}

describe("removeElements", () => {
  it("removes a primitive and its vertices, renumbering the rest", () => {
    const g = twoQuads();
    const next = removeElements(g, { primitives: Uint8Array.from([1, 0]) });
    expect(checkGeometry(next)).toEqual([]);
    expect(next.primitives.count).toBe(1);
    expect(column(next.primitives, "name")).toEqual(["right"]);
    expect([...next.primitives.groups.get("r")!]).toEqual([1]);
    expect([...next.primStart]).toEqual([0, 4]);
    expect([...next.vertexPoint]).toEqual([1, 2, 5, 4]);
    expect(column(next.vertices, "v")).toEqual([4, 5, 6, 7]);
    expect([...next.vertices.groups.get("even")!]).toEqual([1, 0, 1, 0]);
    expect(next.points).toBe(g.points);
  });

  it("removes a point with the vertices on it; primitives stay, renumbered points are rewired", () => {
    const g = twoQuads();
    const next = removeElements(g, { points: Uint8Array.from([0, 1, 0, 0, 0, 0]) });
    expect(checkGeometry(next)).toEqual([]);
    expect(column(next.points, "id")).toEqual([0, 2, 3, 4, 5]);
    expect([...next.points.groups.get("top")!]).toEqual([0, 0, 1, 1, 1]);
    expect([...next.primStart]).toEqual([0, 3, 6]);
    expect([...next.vertexPoint]).toEqual([0, 3, 2, 1, 4, 3]);
    expect(column(next.vertices, "v")).toEqual([0, 2, 3, 5, 6, 7]);
  });

  it("removes single vertices, possibly leaving an empty primitive", () => {
    const next = removeElements(twoQuads(), { vertices: Uint8Array.from([1, 1, 1, 1, 0, 0, 0, 1]) });
    expect(checkGeometry(next)).toEqual([]);
    expect([...next.primStart]).toEqual([0, 0, 3]);
    expect([...next.vertexPoint]).toEqual([1, 2, 5]);
    expect(next.primitives.count).toBe(2);
  });

  it("gives the input back when nothing goes, leaves the input alone, refuses wrong masks", () => {
    const g = twoQuads();
    expect(removeElements(g, {})).toBe(g);
    expect(removeElements(g, { points: new Uint8Array(6) })).toBe(g);
    removeElements(g, { points: Uint8Array.from([1, 1, 1, 1, 1, 1]) });
    expect(g.points.count).toBe(6);
    expect([...g.vertexPoint]).toEqual([0, 1, 4, 3, 1, 2, 5, 4]);
    expect(() => removeElements(g, { points: new Uint8Array(2) })).toThrow();
  });

  it("removing every point empties the vertices", () => {
    const next = removeElements(twoQuads(), { points: new Uint8Array(6).fill(1) });
    expect(checkGeometry(next)).toEqual([]);
    expect(next.points.count).toBe(0);
    expect(next.vertices.count).toBe(0);
    expect([...next.primStart]).toEqual([0, 0, 0]);
  });
});
