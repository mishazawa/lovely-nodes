import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { getAttribute, positions, type Geometry } from "./geometry.js";
import { mirrorGeometry, type MirrorOptions } from "./mirrorGeometry.js";
import { polygonNormal } from "./polygonNormal.js";
import { withAttribute } from "./withAttribute.js";

const base: MirrorOptions = { origin: [0, 0, 0], direction: [1, 0, 0], distance: 0, keepOriginal: true, outputGroup: "" };

function centre(geometry: Geometry, prim: number): number[] {
  const p = positions(geometry).values;
  const start = geometry.primStart[prim] as number;
  const end = geometry.primStart[prim + 1] as number;
  const out = [0, 0, 0];
  for (let v = start; v < end; v++) for (let k = 0; k < 3; k++) out[k] = (out[k] as number) + (p[(geometry.vertexPoint[v] as number) * 3 + k] as number) / (end - start);
  return out;
}

describe("mirrorGeometry", () => {
  it("adds a reflected copy after the original, facing the same way for a sheet across the plane", () => {
    const quad = quadFixture();
    const result = mirrorGeometry(quad, { ...base, origin: [0.5, 0, 0] });
    expect(checkGeometry(result)).toEqual([]);
    expect([result.points.count, result.primitives.count]).toEqual([8, 2]);
    const p = positions(result).values;
    expect(Array.from(p.subarray(12, 24))).toEqual([1.5, 0, -0.5, 1.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5]);
    expect(polygonNormal(p, result.vertexPoint, 4, 8)[1]).toBeCloseTo(1);
    expect(quad.points.count).toBe(4);
  });

  it("fuses the points that meet on the plane with a tolerance", () => {
    const result = mirrorGeometry(quadFixture(), { ...base, origin: [0.5, 0, 0], consolidateTolerance: 0.001 });
    expect(checkGeometry(result)).toEqual([]);
    expect([result.points.count, result.primitives.count]).toEqual([6, 2]);
  });

  it("keeps a closed shape facing outward across a moved plane", () => {
    const result = mirrorGeometry(cubeFixture(), { ...base, distance: 1 });
    const p = positions(result).values;
    for (let prim = 6; prim < 12; prim++) {
      const c = centre(result, prim);
      const n = polygonNormal(p, result.vertexPoint, result.primStart[prim] as number, result.primStart[prim + 1] as number);
      expect((c[0]! - 2) * n[0]! + c[1]! * n[1]! + c[2]! * n[2]!).toBeGreaterThan(0);
    }
  });

  it("mirrors only the chosen primitives into a group, and only them without Keep Original", () => {
    const chosen = Uint8Array.from([0, 0, 0, 1, 0, 0]);
    const kept = mirrorGeometry(cubeFixture(), { ...base, primitives: chosen, outputGroup: "mirrored" });
    expect([kept.points.count, kept.primitives.count]).toEqual([12, 7]);
    expect(Array.from(kept.primitives.groups.get("mirrored") ?? [])).toEqual([0, 0, 0, 0, 0, 0, 1]);
    const only = mirrorGeometry(cubeFixture(), { ...base, primitives: chosen, keepOriginal: false });
    expect([only.points.count, only.primitives.count]).toEqual([4, 1]);
    for (let i = 0; i < 4; i++) expect(positions(only).values[i * 3]).toBe(-0.5);
  });

  it("reflects N with the points", () => {
    const quad = quadFixture();
    const n = createAttribute("vector", 4, [0.6, 0.8, 0]);
    const result = mirrorGeometry(withAttribute(quad, "point", "N", n), base);
    const normals = getAttribute(result, "point", "N");
    if (normals === undefined || normals.type !== "vector") throw new Error("N is missing");
    expect(Array.from(normals.values).slice(12, 15).map((v) => Math.round(v * 1000) / 1000)).toEqual([-0.6, 0.8, 0]);
  });

  it("gives the input back for a zero direction", () => {
    const quad = quadFixture();
    expect(mirrorGeometry(quad, { ...base, direction: [0, 0, 0] })).toBe(quad);
  });
});
