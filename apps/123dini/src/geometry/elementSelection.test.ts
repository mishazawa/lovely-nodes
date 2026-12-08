import { describe, expect, it } from "vitest";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { selectionFromPoints, selectionFromPrimitives } from "./elementSelection.js";

describe("selectionFromPoints", () => {
  it("selects the vertices of the points, and primitives only when all their points are in", () => {
    const quad = quadFixture();
    const partial = selectionFromPoints(quad, Uint8Array.of(1, 1, 0, 0));
    expect([...partial.vertices]).toEqual([1, 1, 0, 0]);
    expect([...partial.primitives]).toEqual([0]);
    const all = selectionFromPoints(quad, Uint8Array.of(1, 1, 1, 1));
    expect([...all.primitives]).toEqual([1]);
  });

  it("does not select a primitive with no vertices", () => {
    const geometry = geometryFromArrays({ points: [[0, 0, 0]], polygons: [[]] });
    expect([...selectionFromPoints(geometry, Uint8Array.of(1)).primitives]).toEqual([0]);
  });
});

describe("selectionFromPrimitives", () => {
  it("selects the primitives' vertices and their points", () => {
    const cube = cubeFixture();
    const prims = new Uint8Array(cube.primitives.count);
    prims[0] = 1;
    const selection = selectionFromPrimitives(cube, prims);
    const start = cube.primStart[0] as number;
    const end = cube.primStart[1] as number;
    expect([...selection.vertices].flatMap((m, v) => (m === 1 ? [v] : []))).toEqual(Array.from({ length: end - start }, (_, i) => start + i));
    const points = new Set(Array.from(cube.vertexPoint.subarray(start, end)));
    expect([...selection.points].flatMap((m, p) => (m === 1 ? [p] : []))).toEqual([...points].sort((a, b) => a - b));
    expect(selection.primitives).toBe(prims);
  });
});
