import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { polyExtrudeOperation } from "./polyextrude.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of polyExtrudeOperation.declaration.parms) parms[parm.name] = parm.default;
  return polyExtrudeOperation.run([input], { ...parms, ...overrides });
}

describe("polyextrude", () => {
  it("extrudes one face of a cube into a closed shape with the front and side groups", () => {
    const cube = cubeFixture();
    const result = run(cube, { group: "0", dist: 0.5 });
    expect(result.problems).toEqual([]);
    expect(checkGeometry(result.geometry)).toEqual([]);
    // The cube's 8 points and 4 new front points; 6 faces and 4 walls.
    expect([result.geometry.points.count, result.geometry.primitives.count]).toEqual([12, 10]);
    expect([...(result.geometry.primitives.groups.get("extrudeFront") ?? [])].reduce((a, b) => a + b, 0)).toBe(1);
    expect([...(result.geometry.primitives.groups.get("extrudeSide") ?? [])].reduce((a, b) => a + b, 0)).toBe(4);
    expect(cube.primitives.count).toBe(6);
  });

  it("extrudes every face on its own with Individual Elements, and names no group when the name is empty", () => {
    const result = run(cubeFixture(), { splittype: "elements", dist: 0.1, sidegroup: "" });
    expect(result.geometry.primitives.count).toBe(6 + 24);
    expect(result.geometry.primitives.groups.has("extrudeSide")).toBe(false);
  });

  it("is an error without an input", () => {
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
