import { describe, expect, it } from "vitest";
import { cubeFixture, linePointsFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import {
  pointFirstVertexIndex,
  pointPrimitiveIndex,
  primFirstVertex,
  primVertexCount,
  primVertexPoint,
  vertexPrimitiveIndex,
} from "./topology.js";

// A triangle and a quad sharing points 1 and 2, an empty polygon, and a lone point 5.
const mixed = geometryFromArrays({
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [2, 0, 0],
    [2, 1, 0],
    [9, 9, 9],
  ],
  polygons: [[0, 1, 2], [1, 3, 4, 2], []],
});

describe("primitive readers", () => {
  it("count vertices and find the first vertex and corner points", () => {
    expect([0, 1, 2].map((p) => primVertexCount(mixed, p))).toEqual([3, 4, 0]);
    expect([0, 1, 2].map((p) => primFirstVertex(mixed, p))).toEqual([0, 3, -1]);
    expect(primVertexPoint(mixed, 1, 3)).toBe(2);
  });
});

describe("vertexPrimitiveIndex", () => {
  it("maps each vertex to its primitive", () => {
    expect([...vertexPrimitiveIndex(mixed)]).toEqual([0, 0, 0, 1, 1, 1, 1]);
    expect([...vertexPrimitiveIndex(cubeFixture())]).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5]);
  });
});

describe("point indexes", () => {
  it("give the lowest vertex wired to each point and its primitive, or -1", () => {
    expect([...pointFirstVertexIndex(mixed)]).toEqual([0, 1, 2, 4, 5, -1]);
    expect([...pointPrimitiveIndex(mixed)]).toEqual([0, 0, 0, 1, 1, -1]);
  });

  it("are all -1 for points without primitives", () => {
    expect([...pointFirstVertexIndex(linePointsFixture(3))]).toEqual([-1, -1, -1]);
    expect([...pointPrimitiveIndex(linePointsFixture(3))]).toEqual([-1, -1, -1]);
  });

  it("do not change the geometry", () => {
    const g = cubeFixture();
    const vertexPoint = [...g.vertexPoint];
    pointPrimitiveIndex(g);
    expect([...g.vertexPoint]).toEqual(vertexPoint);
  });
});
