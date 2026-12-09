import { describe, expect, it } from "vitest";
import { cubeFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { positions } from "./geometry.js";
import { uvGeometry } from "./uvGeometry.js";

describe("uvGeometry", () => {
  it("puts one point per vertex at its uv, keeping the primitives", () => {
    const source = geometryFromArrays({
      points: [[5, 5, 5], [6, 5, 5], [5, 6, 5], [6, 6, 5]],
      polygons: [[0, 1, 2], [1, 3, 2]],
      vertexAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0.5, 0, 0], [1, 1, 0], [0.5, 1, 0]] } },
    });
    const { geometry, sourcePoint, hasUv } = uvGeometry(source);
    expect(hasUv).toBe(true);
    expect(geometry.points.count).toBe(6);
    expect(geometry.primitives.count).toBe(2);
    expect(Array.from(geometry.vertexPoint)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Array.from(positions(geometry).values.slice(9, 12))).toEqual([0.5, 0, 0]);
    expect(Array.from(sourcePoint)).toEqual([0, 1, 2, 1, 3, 2]);
  });

  it("reads a point uv through each vertex's point", () => {
    const source = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[2, 1, 0]], pointAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] } } });
    expect(Array.from(positions(uvGeometry(source).geometry).values)).toEqual([0, 1, 0, 1, 0, 0, 0, 0, 0]);
  });

  it("puts every point at the origin when there is no uv", () => {
    const { geometry, hasUv } = uvGeometry(cubeFixture());
    expect(hasUv).toBe(false);
    expect(positions(geometry).values.every((x) => x === 0)).toBe(true);
  });
});
