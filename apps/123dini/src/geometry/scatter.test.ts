// scatterPoints: seeded points on polygons, by area.
import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { getAttribute, positions } from "./geometry.js";
import { scatterPoints } from "./scatter.js";

describe("scatterPoints", () => {
  it("puts the points on the polygons, and only points", () => {
    const out = scatterPoints(quadFixture(), { count: 200, seed: 1, sourcePrim: false });
    expect(out.points.count).toBe(200);
    expect(out.primitives.count).toBe(0);
    expect(checkGeometry(out)).toEqual([]);
    const p = positions(out).values;
    for (let i = 0; i < 200; i++) {
      expect(Math.abs(p[i * 3] as number)).toBeLessThanOrEqual(0.5 + 1e-6);
      expect(p[i * 3 + 1]).toBeCloseTo(0);
      expect(Math.abs(p[i * 3 + 2] as number)).toBeLessThanOrEqual(0.5 + 1e-6);
    }
  });

  it("is the same for the same seed and spreads by area", () => {
    const a = scatterPoints(quadFixture(), { count: 50, seed: 2, sourcePrim: false });
    const b = scatterPoints(quadFixture(), { count: 50, seed: 2, sourcePrim: false });
    expect(Array.from(positions(a).values)).toEqual(Array.from(positions(b).values));
    // A big square and a small one: the big one (area 9 of 10) gets most points.
    const two = geometryFromArrays({
      points: [[0, 0, 0], [3, 0, 0], [3, 0, 3], [0, 0, 3], [10, 0, 0], [11, 0, 0], [11, 0, 1], [10, 0, 1]],
      polygons: [[0, 3, 2, 1], [4, 7, 6, 5]],
    });
    const out = scatterPoints(two, { count: 1000, seed: 0, sourcePrim: true });
    const source = getAttribute(out, "point", "sourceprim");
    const onBig = source?.type === "int" ? Array.from(source.values).filter((prim) => prim === 0).length : 0;
    expect(onBig).toBeGreaterThan(850);
    expect(onBig).toBeLessThan(950);
  });

  it("keeps to chosen primitives and makes nothing without area", () => {
    const out = scatterPoints(cubeFixture(), { count: 30, seed: 0, sourcePrim: true, primitives: Uint8Array.of(0, 0, 0, 0, 0, 1) });
    const source = getAttribute(out, "point", "sourceprim");
    expect(source?.type === "int" ? new Set(source.values) : undefined).toEqual(new Set([5]));
    const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0]], polygons: [[0, 1]], open: [0] });
    expect(scatterPoints(line, { count: 10, seed: 0, sourcePrim: false }).points.count).toBe(0);
  });
});
