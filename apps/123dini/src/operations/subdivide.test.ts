import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { subdivide } from "./subdivide.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of subdivide.declaration.parms) parms[parm.name] = parm.default;
  return subdivide.run([input], { ...parms, ...overrides });
}

describe("subdivide", () => {
  it("subdivides a cube once by default and twice with Depth 2", () => {
    const once = run(cubeFixture());
    expect(once.problems).toEqual([]);
    expect(checkGeometry(once.geometry)).toEqual([]);
    expect(once.geometry.primitives.count).toBe(24);
    expect(run(cubeFixture(), { iterations: 2 }).geometry.primitives.count).toBe(96);
  });

  it("subdivides only the group", () => {
    expect(run(cubeFixture(), { group: "5" }).geometry.primitives.count).toBe(9);
  });

  it("limits Depth with a warning, and is an error without an input", () => {
    expect(run(cubeFixture(), { iterations: 9 }).problems[0]?.severity).toBe("warning");
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
