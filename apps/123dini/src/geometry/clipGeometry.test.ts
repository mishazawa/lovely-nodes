import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { clipGeometry, type ClipOptions } from "./clipGeometry.js";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { getAttribute, positions, type Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { withAttribute } from "./withAttribute.js";

const base: ClipOptions = { origin: [0, 0, 0], direction: [1, 0, 0], distance: 0, keep: "above", aboveGroup: "", belowGroup: "" };

function counts(geometry: Geometry): number[] {
  return [geometry.points.count, geometry.vertices.count, geometry.primitives.count];
}

function sizes(geometry: Geometry): number[] {
  const out = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) out.push((geometry.primStart[prim + 1] as number) - (geometry.primStart[prim] as number));
  return out;
}

describe("clipGeometry", () => {
  it("keeps the half of a quad above the plane, with new points on the cut", () => {
    const quad = quadFixture();
    const result = clipGeometry(quad, base);
    expect(checkGeometry(result)).toEqual([]);
    expect(counts(result)).toEqual([4, 4, 1]);
    const p = positions(result).values;
    for (let i = 0; i < 4; i++) expect(p[i * 3]).toBeGreaterThanOrEqual(0);
    expect(quad.points.count).toBe(4);
  });

  it("splits a cube into two halves that share the cut points", () => {
    const result = clipGeometry(cubeFixture(), { ...base, direction: [0, 1, 0], keep: "both", aboveGroup: "above", belowGroup: "below" });
    expect(checkGeometry(result)).toEqual([]);
    // 8 corners and 4 cut points; the 4 side faces split in two, top and bottom whole.
    expect(counts(result)).toEqual([12, 40, 10]);
    expect([...(result.primitives.groups.get("above") ?? [])].reduce((a, b) => a + b, 0)).toBe(5);
    expect([...(result.primitives.groups.get("below") ?? [])].reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("interpolates point attributes at the cut", () => {
    const quad = quadFixture();
    const temp = createAttribute("float", 4);
    temp.values.set([0, 0, 10, 10]);
    const result = clipGeometry(withAttribute(quad, "point", "temp", temp), base);
    const values = getAttribute(result, "point", "temp");
    if (values === undefined || values.type !== "float") throw new Error("temp is missing");
    expect(Array.from(values.values).sort((a, b) => a - b)).toEqual([5, 5, 10, 10]);
  });

  it("cuts a concave U into its two arms above, one piece below", () => {
    const u = geometryFromArrays({
      points: [[0, 0, 0], [3, 0, 0], [3, 3, 0], [2, 3, 0], [2, 1, 0], [1, 1, 0], [1, 3, 0], [0, 3, 0]],
      polygons: [[0, 1, 2, 3, 4, 5, 6, 7]],
    });
    const plane = { ...base, origin: [0, 2, 0] as const, direction: [0, 1, 0] as const };
    const above = clipGeometry(u, plane);
    expect(checkGeometry(above)).toEqual([]);
    expect(sizes(above)).toEqual([4, 4]);
    const below = clipGeometry(u, { ...plane, keep: "below" });
    expect(checkGeometry(below)).toEqual([]);
    expect(sizes(below)).toEqual([8]);
  });

  it("cuts an open polyline into runs", () => {
    const line = geometryFromArrays({ points: [[0, -1, 0], [1, 1, 0], [2, -1, 0]], polygons: [[0, 1, 2]], open: [0] });
    const plane = { ...base, direction: [0, 1, 0] as const };
    const above = clipGeometry(line, plane);
    expect(checkGeometry(above)).toEqual([]);
    expect(sizes(above)).toEqual([3]);
    expect([...above.primClosed]).toEqual([0]);
    expect(sizes(clipGeometry(line, { ...plane, keep: "below" }))).toEqual([2, 2]);
  });

  it("leaves primitives that are not chosen whole", () => {
    const result = clipGeometry(cubeFixture(), { ...base, direction: [0, 1, 0], primitives: Uint8Array.from([0, 0, 0, 0, 0, 1]) });
    expect(sizes(result)).toEqual([4, 4, 4, 4, 4, 4]);
    const below = clipGeometry(cubeFixture(), { ...base, direction: [0, 1, 0], keep: "below", primitives: Uint8Array.from([0, 0, 0, 0, 0, 1]) });
    expect(below.primitives.count).toBe(5);
    expect(below.points.count).toBe(8);
  });
});
