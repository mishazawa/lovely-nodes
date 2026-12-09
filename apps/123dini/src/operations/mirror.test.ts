import { describe, expect, it } from "vitest";
import { checkGeometry, cubeFixture, positions, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { mirror } from "./mirror.js";

function run(input: Geometry | undefined, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of mirror.declaration.parms) parms[parm.name] = parm.default;
  return mirror.run([input], { ...parms, ...overrides });
}

describe("mirror", () => {
  it("mirrors a cube moved off the YZ plane and fuses the face it lies on", () => {
    // Cube from x = 0 to 1: its -X face is on the plane, so 4 of the copy's points fuse.
    const cube = cubeFixture();
    const p = positions(cube).values.slice();
    for (let i = 0; i < p.length; i += 3) p[i] = (p[i] as number) + 0.5;
    const moved: Geometry = { ...cube, points: { ...cube.points, attributes: new Map(cube.points.attributes).set("P", { ...positions(cube), values: p }) } };
    const result = run(moved, { createoutputgroup: true });
    expect(result.problems).toEqual([]);
    expect(checkGeometry(result.geometry)).toEqual([]);
    expect([result.geometry.points.count, result.geometry.primitives.count]).toEqual([12, 12]);
    expect([...(result.geometry.primitives.groups.get("mirrored") ?? [])].reduce((a, b) => a + b, 0)).toBe(6);
    expect(run(moved, { consolidatepts: false }).geometry.points.count).toBe(16);
  });

  it("warns about a zero direction", () => {
    expect(run(cubeFixture(), { dirx: 0 }).problems[0]?.severity).toBe("warning");
  });

  it("is an error without an input", () => {
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
