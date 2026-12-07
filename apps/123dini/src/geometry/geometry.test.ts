import { describe, expect, it } from "vitest";
import { readAttributeRow } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { ELEMENT_CLASSES } from "./elementClass.js";
import { elementCount, emptyGeometry, getAttribute, getGroup, groupTableOf, positions, tableOf } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";

describe("emptyGeometry", () => {
  it("has P with no rows, one detail row and no primitives", () => {
    const g = emptyGeometry();
    expect(positions(g).values.length).toBe(0);
    expect(elementCount(g, "point")).toBe(0);
    expect(elementCount(g, "vertex")).toBe(0);
    expect(elementCount(g, "primitive")).toBe(0);
    expect(elementCount(g, "detail")).toBe(1);
    expect([...g.primStart]).toEqual([0]);
    expect(checkGeometry(g)).toEqual([]);
  });

  it("returns independent geometries", () => {
    expect(emptyGeometry().points).not.toBe(emptyGeometry().points);
  });
});

describe("accessors", () => {
  const g = geometryFromArrays({
    points: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
    ],
    polygons: [[0, 1, 2]],
    primitiveAttributes: { name: { type: "string", values: ["tri"] } },
    detailAttributes: { scale: { type: "float", values: [2] } },
    groups: { point: { tip: [2] } },
  });

  it("finds tables, attributes and groups by element class", () => {
    expect(ELEMENT_CLASSES.map((c) => tableOf(g, c).count)).toEqual([3, 3, 1, 1]);
    const name = getAttribute(g, "primitive", "name");
    expect(name !== undefined && readAttributeRow(name, 0)).toBe("tri");
    const scale = getAttribute(g, "detail", "scale");
    expect(scale !== undefined && readAttributeRow(scale, 0)).toEqual([2]);
    expect(getAttribute(g, "point", "missing")).toBeUndefined();
    expect([...(getGroup(g, "point", "tip") ?? [])]).toEqual([0, 0, 1]);
    expect(getGroup(g, "primitive", "tip")).toBeUndefined();
  });

  it("finds the group-holding table of points, vertices and primitives", () => {
    expect(groupTableOf(g, "point")).toBe(g.points);
    expect(groupTableOf(g, "vertex")).toBe(g.vertices);
    expect(groupTableOf(g, "primitive")).toBe(g.primitives);
    expect([...(groupTableOf(g, "point").groups.get("tip") ?? [])]).toEqual([0, 0, 1]);
    expect(groupTableOf(g, "vertex").groups.size).toBe(0);
  });

  it("throws from positions when P is missing", () => {
    const broken = { ...g, points: { ...g.points, attributes: new Map() } };
    expect(() => positions(broken)).toThrow();
  });
});
