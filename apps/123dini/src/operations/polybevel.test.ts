import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, gridFixture, withEdgeGroup, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { polyBevelOperation } from "./polybevel.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of polyBevelOperation.declaration.parms) parms[parm.name] = parm.default;
  return polyBevelOperation.run([input], { ...parms, ...overrides });
}

describe("polybevel", () => {
  it("bevels every sharp edge of a cube by default", () => {
    const result = run(cubeFixture());
    expect(result.problems).toEqual([]);
    expect(checkGeometry(result.geometry)).toEqual([]);
    expect([result.geometry.points.count, result.geometry.primitives.count]).toEqual([24, 26]);
  });

  it("bevels an edge group, and leaves flat edges of a grid alone unless asked", () => {
    const cube = withEdgeGroup(cubeFixture(), "rim", [2, 3]);
    expect(run(cube, { group: "rim" }).geometry.primitives.count).toBe(7);
    const grid = gridFixture(3, 3);
    expect(run(grid, { group: "p3-4-5" }).geometry).toBe(grid);
    expect(run(grid, { group: "p3-4-5", ignoreflat: false }).geometry.primitives.count).toBe(6);
  });

  it("is an error without an input", () => {
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
