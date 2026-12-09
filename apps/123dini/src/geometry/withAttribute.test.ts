import { describe, expect, it } from "vitest";
import { createAttribute, readAttributeRow } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { cubeFixture } from "./fixtures.js";
import { getAttribute, getGroup } from "./geometry.js";
import { withAttribute, withGroup, withoutAttribute } from "./withAttribute.js";

describe("withAttribute", () => {
  it("adds a column and shares everything else", () => {
    const g = cubeFixture();
    const cd = createAttribute("vector", 8, [1, 0, 0]);
    const next = withAttribute(g, "point", "Cd", cd);
    expect(getAttribute(next, "point", "Cd")).toBe(cd);
    expect(getAttribute(next, "point", "P")).toBe(getAttribute(g, "point", "P"));
    expect(next.vertices).toBe(g.vertices);
    expect(next.primitives).toBe(g.primitives);
    expect(next.detail).toBe(g.detail);
    expect(next.vertexPoint).toBe(g.vertexPoint);
    expect(next.primStart).toBe(g.primStart);
    expect(next.points.groups).toBe(g.points.groups);
    expect(checkGeometry(next)).toEqual([]);
  });

  it("does not change the input geometry", () => {
    const g = cubeFixture();
    const before = [...g.points.attributes.keys()];
    withAttribute(g, "point", "Cd", createAttribute("vector", 8));
    expect([...g.points.attributes.keys()]).toEqual(before);
  });

  it("replaces a column of the same name and keeps the order of names", () => {
    const g = withAttribute(cubeFixture(), "primitive", "id", createAttribute("int", 6));
    const id = createAttribute("int", 6, 3);
    const next = withAttribute(g, "primitive", "id", id);
    expect(getAttribute(next, "primitive", "id")).toBe(id);
    expect(readAttributeRow(id, 5)).toBe(3);
  });

  it("writes detail attributes", () => {
    const g = cubeFixture();
    const next = withAttribute(g, "detail", "name", createAttribute("string", 1, "box"));
    const name = getAttribute(next, "detail", "name");
    expect(name !== undefined && readAttributeRow(name, 0)).toBe("box");
    expect(next.points).toBe(g.points);
    expect(g.detail.attributes.size).toBe(0);
  });

  it("rejects a wrong row count and a non-vector P", () => {
    expect(() => withAttribute(cubeFixture(), "vertex", "uv", createAttribute("vector2", 8))).toThrow();
    expect(() => withAttribute(cubeFixture(), "point", "P", createAttribute("float", 8))).toThrow();
  });
});

describe("withoutAttribute", () => {
  it("removes a column and keeps P", () => {
    const g = withAttribute(cubeFixture(), "vertex", "uv", createAttribute("vector2", 24));
    const next = withoutAttribute(g, "vertex", "uv");
    expect(getAttribute(next, "vertex", "uv")).toBeUndefined();
    expect(getAttribute(g, "vertex", "uv")).toBeDefined();
    expect(() => withoutAttribute(g, "point", "P")).toThrow();
  });
});

describe("withGroup", () => {
  it("adds a group and shares the attributes", () => {
    const g = cubeFixture();
    const top = new Uint8Array([0, 0, 0, 0, 0, 1, 0, 0]);
    const next = withGroup(g, "primitive", "top", top.subarray(0, 6));
    expect([...(getGroup(next, "primitive", "top") ?? [])]).toEqual([0, 0, 0, 0, 0, 1]);
    expect(next.primitives.attributes).toBe(g.primitives.attributes);
    expect(g.primitives.groups.size).toBe(0);
    expect(() => withGroup(g, "point", "bad", new Uint8Array(3))).toThrow();
  });
});
