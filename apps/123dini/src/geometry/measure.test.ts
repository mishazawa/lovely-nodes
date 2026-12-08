// Measuring: areas, perimeters, bounds; and the box between two corners.
import { describe, expect, it } from "vitest";
import { boxGeometry } from "./boxGeometry.js";
import { checkGeometry } from "./checkGeometry.js";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { pointBounds, primitiveAreas, primitivePerimeters } from "./measure.js";

describe("primitiveAreas and primitivePerimeters", () => {
  it("measures a unit quad and the faces of a unit cube", () => {
    expect(Array.from(primitiveAreas(quadFixture()))).toEqual([1]);
    expect(Array.from(primitivePerimeters(quadFixture()))).toEqual([4]);
    expect(Array.from(primitiveAreas(cubeFixture()))).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("gives a polyline its length and no area", () => {
    const line = geometryFromArrays({ points: [[0, 0, 0], [3, 0, 0], [3, 4, 0]], polygons: [[0, 1, 2]], open: [0] });
    expect(Array.from(primitivePerimeters(line))).toEqual([7]);
    expect(Array.from(primitiveAreas(line))).toEqual([0]);
  });
});

describe("pointBounds and boxGeometry", () => {
  it("bounds all points or the chosen ones", () => {
    expect(pointBounds(cubeFixture())).toEqual({ min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] });
    expect(pointBounds(cubeFixture(), Uint8Array.of(0, 1, 0, 0, 0, 0, 0, 0))).toEqual({ min: [0.5, -0.5, -0.5], max: [0.5, -0.5, -0.5] });
    expect(pointBounds(cubeFixture(), new Uint8Array(8))).toBeUndefined();
  });

  it("makes a clean box between two corners", () => {
    const box = boxGeometry([0, 0, 0], [1, 2, 3]);
    expect(checkGeometry(box)).toEqual([]);
    expect(pointBounds(box)).toEqual({ min: [0, 0, 0], max: [1, 2, 3] });
    expect(Array.from(primitiveAreas(box)).reduce((a, b) => a + b, 0)).toBeCloseTo(22);
  });
});
