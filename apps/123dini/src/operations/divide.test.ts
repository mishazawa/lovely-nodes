import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { divide } from "./divide.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of divide.declaration.parms) parms[parm.name] = parm.default;
  return divide.run([input], { ...parms, ...overrides });
}

describe("divide", () => {
  it("triangulates a cube into 12 triangles by default, sharing its 8 points", () => {
    const cube = cubeFixture();
    const result = run(cube);
    expect(checkGeometry(result.geometry)).toEqual([]);
    expect([result.geometry.points.count, result.geometry.primitives.count, result.geometry.vertices.count]).toEqual([8, 12, 36]);
    expect(cube.primitives.count).toBe(6);
  });

  it("divides only the group, keeps quads at Maximum Edges 4, and passes through with Convex Polygons off", () => {
    expect(run(cubeFixture(), { group: "0" }).geometry.primitives.count).toBe(7);
    const cube = cubeFixture();
    expect(run(cube, { numedges: 4 }).geometry).toBe(cube);
    expect(run(cube, { convex: false }).geometry).toBe(cube);
  });

  it("is an error without an input", () => {
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
