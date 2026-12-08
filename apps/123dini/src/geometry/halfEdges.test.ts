import { describe, expect, it } from "vitest";
import { cubeFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { halfEdgeIndex, hedgeDstPoint, hedgeDstVertex, hedgeNext, hedgePrev, hedgeSrcPoint, isHalfEdge } from "./halfEdges.js";

// A triangle (vertices 0-2) and a quad (3-6) sharing the edge between points 1
// and 2, an empty polygon, and a one-corner polygon (vertex 7) on point 5.
const mixed = geometryFromArrays({
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [2, 0, 0],
    [2, 1, 0],
    [9, 9, 9],
  ],
  polygons: [[0, 1, 2], [1, 3, 4, 2], [], [5]],
});
const index = halfEdgeIndex(mixed);
const hedges = [0, 1, 2, 3, 4, 5, 6, 7];

describe("half-edge readers", () => {
  it("walk each polygon round, wrapping at its ends", () => {
    expect(hedges.map((h) => hedgeNext(mixed, index, h))).toEqual([1, 2, 0, 4, 5, 6, 3, 7]);
    expect(hedges.map((h) => hedgePrev(mixed, index, h))).toEqual([2, 0, 1, 6, 3, 4, 5, 7]);
    expect(hedges.map((h) => hedgeDstVertex(mixed, index, h))).toEqual([1, 2, 0, 4, 5, 6, 3, 7]);
  });

  it("give the points each half-edge joins", () => {
    expect(hedges.map((h) => hedgeSrcPoint(mixed, index, h))).toEqual([0, 1, 2, 1, 3, 4, 2, 5]);
    expect(hedges.map((h) => hedgeDstPoint(mixed, index, h))).toEqual([1, 2, 0, 3, 4, 2, 1, 5]);
  });

  it("give -1 for what is not a half-edge", () => {
    for (const h of [-1, 8, 0.5, Number.NaN]) {
      expect(isHalfEdge(mixed, index, h)).toBe(false);
      expect(hedgeNext(mixed, index, h)).toBe(-1);
      expect(hedgePrev(mixed, index, h)).toBe(-1);
      expect(hedgeSrcPoint(mixed, index, h)).toBe(-1);
      expect(hedgeDstPoint(mixed, index, h)).toBe(-1);
    }
  });
});

describe("half-edges of an open polyline", () => {
  // An open polyline 0 → 1 → 2 (vertices 0-2), then a closed triangle on the same points (3-5).
  const line = geometryFromArrays({
    points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]],
    polygons: [[0, 1, 2], [0, 1, 2]],
    open: [0],
  });
  const lineIndex = halfEdgeIndex(line);

  it("has no half-edge from its last vertex", () => {
    expect([0, 1, 2].map((h) => isHalfEdge(line, lineIndex, h))).toEqual([true, true, false]);
    expect([...lineIndex.starts]).toEqual([1, 1, 0, 1, 1, 1]);
  });

  it("does not wrap: the first has no previous, the last no next", () => {
    expect([0, 1, 2].map((h) => hedgeNext(line, lineIndex, h))).toEqual([1, -1, -1]);
    expect([0, 1, 2].map((h) => hedgePrev(line, lineIndex, h))).toEqual([-1, 0, -1]);
    expect([0, 1, 2].map((h) => hedgeDstVertex(line, lineIndex, h))).toEqual([1, 2, -1]);
    expect([0, 1, 2].map((h) => hedgeDstPoint(line, lineIndex, h))).toEqual([1, 2, -1]);
  });

  it("shares edges with closed polygons but leaves the vertex that starts none out of every group", () => {
    // 0 → 1 (0, 3) and 1 → 2 (1, 4) are shared; the triangle's 2 → 0 (5) is alone.
    expect([...lineIndex.equivalentCount]).toEqual([2, 2, 0, 2, 2, 1]);
    expect([...lineIndex.primary]).toEqual([0, 1, -1, 0, 1, 5]);
    expect([...lineIndex.nextEquivalent]).toEqual([3, 4, -1, 0, 1, 5]);
  });

  it("gives a one-corner open polyline no half-edge", () => {
    const dot = geometryFromArrays({ points: [[0, 0, 0]], polygons: [[0]], open: [0] });
    expect(isHalfEdge(dot, halfEdgeIndex(dot), 0)).toBe(false);
  });
});

describe("halfEdgeIndex", () => {
  it("groups the half-edges joining the same two points, in either direction", () => {
    // 1 → 2 (hedge 1) and 2 → 1 (hedge 6) are one edge.
    expect([...index.equivalentCount]).toEqual([1, 2, 1, 1, 1, 1, 2, 1]);
    expect([...index.nextEquivalent]).toEqual([0, 6, 2, 3, 4, 5, 1, 7]);
    expect([...index.primary]).toEqual([0, 1, 2, 3, 4, 5, 1, 7]);
    expect([...index.vertexPrimitive]).toEqual([0, 0, 0, 1, 1, 1, 1, 3]);
  });

  it("gives each cube edge two half-edges, its primary the lower", () => {
    const cube = cubeFixture();
    const cubeIndex = halfEdgeIndex(cube);
    for (let h = 0; h < 24; h++) {
      expect(cubeIndex.equivalentCount[h]).toBe(2);
      const other = cubeIndex.nextEquivalent[h] as number;
      expect(other).not.toBe(h);
      expect(cubeIndex.nextEquivalent[other]).toBe(h);
      expect(hedgeSrcPoint(cube, cubeIndex, other)).toBe(hedgeDstPoint(cube, cubeIndex, h));
      expect(cubeIndex.primary[h]).toBe(Math.min(h, other));
    }
  });

  it("cycles through three or more equivalent half-edges in ascending order", () => {
    const fan = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]],
      polygons: [[0, 1, 2], [1, 0, 3], [0, 1, 4]],
    });
    const fanIndex = halfEdgeIndex(fan);
    // 0 → 1 is hedge 0, 1 → 0 is hedge 3, 0 → 1 again is hedge 6.
    expect([0, 3, 6].map((h) => fanIndex.nextEquivalent[h])).toEqual([3, 6, 0]);
    expect([0, 3, 6].map((h) => fanIndex.equivalentCount[h])).toEqual([3, 3, 3]);
    expect([0, 3, 6].map((h) => fanIndex.primary[h])).toEqual([0, 0, 0]);
  });

  it("is empty for a geometry without primitives", () => {
    const points = geometryFromArrays({ points: [[0, 0, 0]] });
    expect(halfEdgeIndex(points).primary.length).toBe(0);
  });
});
