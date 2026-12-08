import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { copyGeometry } from "./copyGeometry.js";
import { edgePatternMask } from "./edgePattern.js";
import { edgesPattern, geometryEdges, maskedPairs, normalizePairs, pairRuns, remapEdgeGroups, withEdgeGroup } from "./edges.js";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { fusePoints } from "./fusePoints.js";
import type { Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { mergeGeometries } from "./mergeGeometries.js";
import { removeElements } from "./removeElements.js";
import { IDENTITY, translation } from "./transformMatrix.js";

const pairsOf = (geometry: Geometry, name: string) => Array.from(geometry.edgeGroups.get(name) ?? []);

describe("geometryEdges", () => {
  it("lists a cube's 12 edges once each, and a polyline's without a closing edge", () => {
    const edges = geometryEdges(cubeFixture());
    expect(edges.length / 2).toBe(12);
    expect(Array.from(edges.subarray(0, 6))).toEqual([0, 1, 0, 2, 0, 4]);
    const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], polygons: [[0, 1, 2]], open: [0] });
    expect(Array.from(geometryEdges(line))).toEqual([0, 1, 1, 2]);
  });

  it("normalizes pairs: ordered, sorted, no repeats and no pairs of one point", () => {
    expect(Array.from(normalizePairs([3, 1, 1, 3, 0, 2, 4, 4]))).toEqual([0, 2, 1, 3]);
    expect(Array.from(normalizePairs([5, 2, 2, 9, 2, 5, 9, 2, 2, 7, 0, 2]))).toEqual([0, 2, 2, 5, 2, 7, 2, 9]);
    expect(Array.from(normalizePairs(new Int32Array([1, 0, -1, 2])))).toEqual([0, 1]);
    expect(Array.from(normalizePairs([]))).toEqual([]);
  });

  it("groups pairs by their lower point, each partner once and sorted", () => {
    const { start, partners } = pairRuns([3, 1, 1, 3, 0, 2, 4, 4, 1, 0, 3, 0]);
    // Point 0: 1, 2, 3; point 1: 3; points 2, 3 and 4: none.
    expect(Array.from(start)).toEqual([0, 3, 4, 4, 4, 4]);
    expect(Array.from(partners)).toEqual([1, 2, 3, 3]);
    expect(Array.from(pairRuns([]).start)).toEqual([0]);
  });
});

describe("edgePatternMask", () => {
  const cube = withEdgeGroup(cubeFixture(), "top", [2, 3, 3, 7, 6, 7, 2, 6]);
  const selected = (pattern: string) => edgesPattern(maskedPairs(geometryEdges(cube), edgePatternMask(cube, pattern)));

  it("selects edges by point pairs and paths, skipping pairs that are not edges", () => {
    expect(selected("p1-0")).toBe("p0-1");
    expect(selected("p0-1-3-2")).toBe("p0-1 p1-3 p2-3");
    expect(selected("p0-7")).toBe("");
  });

  it("selects every edge with * or nothing, groups by name or glob, and removes with ^", () => {
    expect(edgePatternMask(cube, "").every((v) => v === 1)).toBe(true);
    expect(edgePatternMask(cube, "*").every((v) => v === 1)).toBe(true);
    expect(selected("to*")).toBe("p2-3 p2-6 p3-7 p6-7");
    expect(selected("top ^p2-3")).toBe("p2-6 p3-7 p6-7");
    expect(edgePatternMask(cube, "^top").filter((v) => v === 1)).toHaveLength(8);
  });
});

describe("edge groups through operations", () => {
  it("drop pairs that lose a point when points are removed, and renumber the rest", () => {
    const cube = withEdgeGroup(cubeFixture(), "g", [0, 1, 2, 3]);
    const result = removeElements(cube, { points: Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0]) });
    expect(checkGeometry(result)).toEqual([]);
    expect(pairsOf(result, "g")).toEqual([1, 2]);
  });

  it("follow fused points to the kept one", () => {
    const two = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [1, 0, 0], [2, 0, 0]],
      polygons: [[0, 1], [2, 3]],
      open: [0, 1],
      edgeGroups: { g: [2, 3] },
    });
    const result = fusePoints(two, { distance: 0.01, removeDegenerate: false }).geometry;
    expect(checkGeometry(result)).toEqual([]);
    expect(pairsOf(result, "g")).toEqual([1, 2]);
  });

  it("are moved by each part's first point when merged or copied", () => {
    const quad = withEdgeGroup(quadFixture(), "g", [0, 1]);
    const merged = mergeGeometries([quad, quad]).geometry;
    expect(pairsOf(merged, "g")).toEqual([0, 1, 4, 5]);
    const copied = copyGeometry(quad, [IDENTITY, translation([2, 0, 0])]);
    expect(pairsOf(copied, "g")).toEqual([0, 1, 4, 5]);
    expect(checkGeometry(copied)).toEqual([]);
  });

  it("remap through a point map", () => {
    const groups = new Map([["g", Int32Array.from([0, 1, 1, 2])]]);
    expect(Array.from(remapEdgeGroups(groups, Int32Array.from([2, -1, 0])).get("g") ?? [])).toEqual([]);
    expect(Array.from(remapEdgeGroups(groups, Int32Array.from([2, 1, 0])).get("g") ?? [])).toEqual([0, 1, 1, 2]);
  });

  it("are checked: a pair out of range or order is a problem", () => {
    const bad = { ...quadFixture(), edgeGroups: new Map([["g", Int32Array.from([1, 0])]]) };
    expect(checkGeometry(bad)).toHaveLength(1);
  });
});
