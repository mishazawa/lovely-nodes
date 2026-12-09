// Renumbering points and primitives; deterministic random numbers.
import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { withEdgeGroup } from "./edges.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { positions } from "./geometry.js";
import { hashRandom } from "./random.js";
import { reorderPoints, reorderPrimitives, sortOrder } from "./reorder.js";

function twoTriangles() {
  return geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], polygons: [[0, 1, 2], [1, 3, 2]] });
}

describe("reorderPoints", () => {
  it("moves points and keeps primitives on the same positions, edge groups too", () => {
    const geometry = withEdgeGroup(twoTriangles(), "e", [0, 1]);
    const out = reorderPoints(geometry, Int32Array.of(3, 2, 1, 0));
    expect(Array.from(positions(out).values.slice(0, 3))).toEqual([1, 1, 0]);
    expect(Array.from(out.vertexPoint)).toEqual([3, 2, 1, 2, 0, 1]);
    expect(Array.from(out.edgeGroups.get("e") ?? [])).toEqual([2, 3]);
    expect(checkGeometry(out)).toEqual([]);
  });
});

describe("reorderPrimitives", () => {
  it("moves primitives with their vertices", () => {
    const out = reorderPrimitives(twoTriangles(), Int32Array.of(1, 0));
    expect(Array.from(out.vertexPoint)).toEqual([1, 3, 2, 0, 1, 2]);
    expect(Array.from(out.primStart)).toEqual([0, 3, 6]);
    expect(checkGeometry(out)).toEqual([]);
  });
});

describe("sortOrder and hashRandom", () => {
  it("sorts ascending with ties by index", () => {
    expect(Array.from(sortOrder([3, 1, 2, 1]))).toEqual([1, 3, 2, 0]);
  });

  it("gives the same number for the same seed and index, in 0 … 1", () => {
    expect(hashRandom(1, 5)).toBe(hashRandom(1, 5));
    expect(hashRandom(1, 5)).not.toBe(hashRandom(2, 5));
    for (let i = 0; i < 100; i++) {
      const value = hashRandom(0, i);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
