// Normal: where N goes, the cusp angle, the group, and the input unchanged.
import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, geometryFromArrays, getAttribute, withAttribute, createAttribute, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { normal } from "./normal.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of normal.declaration.parms) parms[parm.name] = parm.default;
  return normal.run([input], { ...parms, ...overrides });
}

function n(geometry: Geometry, elementClass: "point" | "vertex" | "primitive" | "detail"): number[][] {
  const attribute = getAttribute(geometry, elementClass, "N");
  if (attribute === undefined || attribute.type !== "vector") return [];
  const out: number[][] = [];
  for (let i = 0; i < attribute.values.length; i += 3) out.push([0, 1, 2].map((k) => Math.round((attribute.values[i + k] as number) * 1e4) / 1e4));
  return out;
}

describe("normal", () => {
  it("adds hard-edged vertex normals by default, and leaves the input alone", () => {
    const cube = cubeFixture();
    const result = run(cube);
    expect(result.problems).toEqual([]);
    expect(checkGeometry(result.geometry)).toEqual([]);
    const vertices = n(result.geometry, "vertex");
    expect(vertices).toHaveLength(24);
    for (const row of vertices) expect(row.filter((c) => c !== 0)).toHaveLength(1);
    expect(getAttribute(cube, "vertex", "N")).toBeUndefined();
  });

  it("smooths the cube's corners at a cusp angle of 180", () => {
    const s = Math.round((1 / Math.sqrt(3)) * 1e4) / 1e4;
    for (const row of n(run(cubeFixture(), { cuspangle: 180 }).geometry, "vertex")) expect(row.map(Math.abs)).toEqual([s, s, s]);
  });

  it("adds N to points, primitives or the detail, and takes it off the vertices when it goes on points", () => {
    const withVertexN = run(cubeFixture()).geometry;
    const points = run(withVertexN, { type: "points" }).geometry;
    expect(n(points, "point")).toHaveLength(8);
    expect(getAttribute(points, "vertex", "N")).toBeUndefined();
    expect(n(run(cubeFixture(), { type: "primitives" }).geometry, "primitive")).toHaveLength(6);
    expect(n(run(cubeFixture(), { type: "detail" }).geometry, "detail")).toEqual([[0, 0, 0]]);
  });

  it("computes only the group's faces; other primitives keep their N", () => {
    const two = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], polygons: [[0, 1, 2], [0, 3, 1]] });
    const old = withAttribute(two, "primitive", "N", { ...createAttribute("vector", 0), values: Float32Array.from([9, 9, 9, 9, 9, 9]) });
    const result = run(old, { type: "primitives", group: "0" });
    expect(n(result.geometry, "primitive")).toEqual([[0, 0, 1], [9, 9, 9]]);
  });

  it("is an error without an input", () => {
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
