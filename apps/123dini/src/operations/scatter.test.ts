// Scatter: the node around scatterPoints.
import { describe, expect, it } from "vitest";
import { cubeFixture, linePointsFixture } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { scatter } from "./scatter.js";

function parmsOf(overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of scatter.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

describe("Scatter", () => {
  it("makes Total Count points on a group", () => {
    const cube = cubeFixture();
    const result = scatter.run([cube], parmsOf({ npts: 25, group: "0-1" }));
    expect(result.problems).toEqual([]);
    expect(result.geometry.points.count).toBe(25);
    expect(cube.primitives.count).toBe(6);
  });

  it("warns when there is nothing to scatter on", () => {
    const result = scatter.run([linePointsFixture(4)], parmsOf({ npts: 10 }));
    expect(result.geometry.points.count).toBe(0);
    expect(result.problems).toHaveLength(1);
  });
});
