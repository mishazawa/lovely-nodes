import { describe, expect, it } from "vitest";
import { appendPoints } from "./appendPoints.js";
import { readAttributeRow } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { getAttribute, getGroup } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";

function quadWithAttributes() {
  return geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
    polygons: [[0, 1, 2, 3]],
    pointAttributes: {
      w: { type: "float", values: [1, 2, 3, 4], default: 7 },
      id: { type: "int", values: [10, 11, 12, 13], default: -1 },
      tag: { type: "string", values: ["a", "b", "a", "b"], default: "none" },
    },
    groups: { point: { left: [0, 3] } },
  });
}

function column(geometry: ReturnType<typeof quadWithAttributes>, name: string): unknown[] {
  const attribute = getAttribute(geometry, "point", name);
  if (attribute === undefined) return expect.fail(`no point attribute ${name}`);
  return Array.from({ length: geometry.points.count }, (_, row) => readAttributeRow(attribute, row));
}

describe("appendPoints", () => {
  it("adds points after the existing ones, with the given P", () => {
    const next = appendPoints(quadWithAttributes(), [5, 6, 7, 8, 9, 10]);
    expect(next.points.count).toBe(6);
    expect(column(next, "P")).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [5, 6, 7], [8, 9, 10]]);
    expect(checkGeometry(next)).toEqual([]);
  });

  it("gives new points every attribute's default and no group", () => {
    const next = appendPoints(quadWithAttributes(), [5, 6, 7]);
    expect(column(next, "w")).toEqual([[1], [2], [3], [4], [7]]);
    expect(column(next, "id")).toEqual([10, 11, 12, 13, -1]);
    expect(column(next, "tag")).toEqual(["a", "b", "a", "b", "none"]);
    expect([...(getGroup(next, "point", "left") ?? [])]).toEqual([1, 0, 0, 1, 0]);
  });

  it("shares what it does not change and leaves the input alone", () => {
    const g = quadWithAttributes();
    const next = appendPoints(g, [5, 6, 7]);
    expect(next.vertices).toBe(g.vertices);
    expect(next.primitives).toBe(g.primitives);
    expect(next.detail).toBe(g.detail);
    expect(next.vertexPoint).toBe(g.vertexPoint);
    expect(next.primStart).toBe(g.primStart);
    expect(g.points.count).toBe(4);
    expect(column(g, "w")).toEqual([[1], [2], [3], [4]]);
    expect(getAttribute(g, "point", "tag")).toMatchObject({ strings: ["a", "b"] });
  });

  it("gives the input back when there is nothing to add, and refuses broken triples", () => {
    const g = quadWithAttributes();
    expect(appendPoints(g, [])).toBe(g);
    expect(() => appendPoints(g, [1, 2])).toThrow();
  });
});

describe("appendPoints with copies", () => {
  it("copies every attribute and group of an old point, and follows copies of new points", () => {
    const g = quadWithAttributes();
    const next = appendPoints(g, [5, 6, 7, 0, 0, 0, 9, 9, 9, 0, 0, 0], [-1, 3, 4, 6]);
    expect(checkGeometry(next)).toEqual([]);
    expect(column(next, "P")).toEqual([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [5, 6, 7], [0, 1, 0], [5, 6, 7], [5, 6, 7]]);
    expect(column(next, "id")).toEqual([10, 11, 12, 13, -1, 13, -1, -1]);
    expect(column(next, "tag")).toEqual(["a", "b", "a", "b", "none", "b", "none", "none"]);
    expect([...(getGroup(next, "point", "left") ?? [])]).toEqual([1, 0, 0, 1, 0, 1, 0, 0]);
    expect(g.points.count).toBe(4);
  });

  it("refuses a copy of a point that does not exist yet", () => {
    const g = quadWithAttributes();
    expect(() => appendPoints(g, [0, 0, 0], [4])).toThrow();
    expect(() => appendPoints(g, [0, 0, 0], [])).toThrow();
  });
});
