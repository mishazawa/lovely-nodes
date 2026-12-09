import { describe, expect, it } from "vitest";
import { checkGeometry, positions, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { clip } from "./clip.js";
import { sphere } from "./sphere.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of clip.declaration.parms) parms[parm.name] = parm.default;
  return clip.run([input], { ...parms, ...overrides });
}

function ball(): Geometry {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of sphere.declaration.parms) parms[parm.name] = parm.default;
  return sphere.run([], parms).geometry;
}

describe("clip", () => {
  it("keeps the upper half of a sphere, every point at or above the plane", () => {
    const result = run(ball(), { dist: 0.25 });
    expect(result.problems).toEqual([]);
    expect(checkGeometry(result.geometry)).toEqual([]);
    const p = positions(result.geometry).values;
    for (let i = 1; i < p.length; i += 3) expect(p[i]).toBeGreaterThanOrEqual(0.25 - 1e-6);
  });

  it("keeps both sides split with All, in their groups", () => {
    const input = ball();
    const result = run(input, { clipop: "both", dist: 0.25, creategroups: true });
    expect(checkGeometry(result.geometry)).toEqual([]);
    const above = [...(result.geometry.primitives.groups.get("above") ?? [])].reduce((a, b) => a + b, 0);
    const below = [...(result.geometry.primitives.groups.get("below") ?? [])].reduce((a, b) => a + b, 0);
    expect(above + below).toBe(result.geometry.primitives.count);
    expect(result.geometry.primitives.count).toBeGreaterThan(input.primitives.count);
  });

  it("warns about a zero direction, and is an error without an input", () => {
    expect(run(ball(), { diry: 0 }).problems[0]?.severity).toBe("warning");
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
