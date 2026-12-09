import { describe, expect, it } from "vitest";
import { checkGeometry, geometryFromArrays, type Geometry } from "../geometry/index.js";
import type { Parms } from "./declaration.js";
import { fuse } from "./fuse.js";
import { merge } from "./merge.js";
import { box } from "./box.js";

function parmsOf(operation: typeof fuse, overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of operation.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

const run = (input: Geometry | undefined, overrides: Parms = {}) => fuse.run([input], parmsOf(fuse, overrides));

describe("fuse", () => {
  it("welds two boxes touching face to face where their corners meet", () => {
    const a = box.run([], parmsOf(box)).geometry;
    const b = box.run([], parmsOf(box, { tx: 1 })).geometry;
    const both = merge.run([a, b], {}).geometry;
    const result = run(both);
    expect(checkGeometry(result.geometry)).toEqual([]);
    expect(result.geometry.points.count).toBe(12);
    expect(result.geometry.primitives.count).toBe(12);
  });

  it("fuses only the group's points, and leaves the input unchanged", () => {
    const g = geometryFromArrays({ points: [[0, 0, 0], [0, 0, 0], [5, 0, 0], [5, 0, 0]] });
    expect(run(g, { group: "0 1" }).geometry.points.count).toBe(3);
    expect(g.points.count).toBe(4);
  });

  it("keeps degenerate primitives when told to", () => {
    const g = geometryFromArrays({ points: [[0, 0, 0], [0, 0, 0], [1, 0, 0]], polygons: [[0, 1, 2]] });
    expect(run(g).geometry.primitives.count).toBe(0);
    expect(run(g, { deldegen: false }).geometry.primitives.count).toBe(1);
  });

  it("is an error without an input", () => {
    expect(run(undefined).problems[0]?.severity).toBe("error");
  });
});
