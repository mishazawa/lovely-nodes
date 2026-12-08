import { describe, expect, it } from "vitest";
import { checkGeometry, geometryFromArrays, positions, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { sweep } from "./sweep.js";

const curve = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 1]], polygons: [[0, 1, 2]], open: [0] });

function run(inputs: (Geometry | undefined)[], overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of sweep.declaration.parms) parms[parm.name] = parm.default;
  return sweep.run(inputs, { ...parms, ...overrides });
}

describe("sweep", () => {
  it("makes a round tube of Columns sides by default, capped on request", () => {
    const result = run([curve]);
    expect(result.problems).toEqual([]);
    expect(checkGeometry(result.geometry)).toEqual([]);
    expect([result.geometry.points.count, result.geometry.primitives.count]).toEqual([24, 16]);
    expect(run([curve], { endcaps: true }).geometry.primitives.count).toBe(18);
  });

  it("makes a flat ribbon of Width lying in the curve's plane, and a square tube", () => {
    const ribbon = run([curve], { surfaceshape: "ribbon", cols: 2, width: 1 }).geometry;
    expect([ribbon.points.count, ribbon.primitives.count]).toEqual([9, 4]);
    const p = positions(ribbon).values;
    for (let i = 1; i < p.length; i += 3) expect(p[i]).toBeCloseTo(0);
    expect(run([curve], { surfaceshape: "square" }).geometry.primitives.count).toBe(8);
  });

  it("sweeps the second input's primitives, and is an error without them", () => {
    const section = geometryFromArrays({ points: [[0, 0, 0], [0, 1, 0]], polygons: [[0, 1]], open: [0] });
    expect(run([curve, section], { surfaceshape: "input" }).geometry.primitives.count).toBe(2);
    expect(run([curve], { surfaceshape: "input" }).problems[0]?.severity).toBe("error");
    expect(run([undefined]).problems[0]?.severity).toBe("error");
  });
});
