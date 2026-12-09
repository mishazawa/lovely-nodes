// The Group parm: which class it names, and Transform, Attribute Wrangle and Copy to
// Points restricted by it. Inputs are unchanged afterwards.
import { describe, expect, it } from "vitest";
import { cubeFixture, geometryFromArrays, linePointsFixture, positions, quadFixture, withEdgeGroup, withGroup, type Geometry } from "../geometry/index.js";
import { attribWrangle } from "./attribwrangle.js";
import { copyToPoints } from "./copytopoints.js";
import type { Operation, Parms } from "./declaration.js";
import { groupClass, groupClassWithEdges, groupSelection, guessGroupClass, guessesEdges } from "./groupParms.js";
import { xform } from "./xform.js";

function parmsOf(operation: Operation, overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of operation.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

function ys(geometry: Geometry): number[] {
  const p = positions(geometry).values;
  return Array.from({ length: geometry.points.count }, (_, i) => p[i * 3 + 1] as number);
}

function withPointGroup(geometry: Geometry, name: string, members: readonly number[]): Geometry {
  const mask = new Uint8Array(geometry.points.count);
  for (const member of members) mask[member] = 1;
  return withGroup(geometry, "point", name, mask);
}

describe("groupClass", () => {
  it("guesses points only for a pattern naming a point group and no primitive group", () => {
    const quad = withPointGroup(quadFixture(), "corner", [0]);
    expect(guessGroupClass(quad, "corner")).toBe("point");
    expect(guessGroupClass(quad, "^corn*")).toBe("point");
    expect(guessGroupClass(quad, "0-3")).toBe("primitive");
    expect(guessGroupClass(quad, "nothing")).toBe("primitive");
    const both = withGroup(quad, "primitive", "corner", Uint8Array.of(1));
    expect(guessGroupClass(both, "corner")).toBe("primitive");
  });

  it("follows Group Type when it is not Guess", () => {
    expect(groupClass(quadFixture(), { group: "0", grouptype: "points" })).toBe("point");
    expect(groupClass(quadFixture(), { group: "0", grouptype: "prims" })).toBe("primitive");
  });

  it("selects nothing special for an empty group", () => {
    expect(groupSelection(quadFixture(), { group: " ", grouptype: "guess" })).toBeUndefined();
  });
});

describe("Transform with a Group", () => {
  it("moves only the points of the group", () => {
    const quad = withPointGroup(quadFixture(), "left", [0, 3]);
    const result = xform.run([quad], parmsOf(xform, { group: "left", ty: 1 }));
    expect(result.problems).toEqual([]);
    expect(ys(result.geometry)).toEqual([1, 0, 0, 1]);
    expect(ys(quad)).toEqual([0, 0, 0, 0]);
  });

  it("moves the points of the primitives a number range picks", () => {
    const two = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [5, 0, 0], [6, 0, 0], [6, 0, 1]],
      polygons: [[0, 1, 2], [3, 4, 5]],
    });
    const result = xform.run([two], parmsOf(xform, { group: "1", ty: 2 }));
    expect(ys(result.geometry)).toEqual([0, 0, 0, 2, 2, 2]);
  });
});

describe("Transform with an edge Group", () => {
  it("moves the points at the ends of the edges", () => {
    const quad = quadFixture();
    const result = xform.run([quad], parmsOf(xform, { group: "p1-2", grouptype: "edges", ty: 1 }));
    expect(result.problems).toEqual([]);
    expect(ys(result.geometry)).toEqual([0, 1, 1, 0]);
    expect(ys(quad)).toEqual([0, 0, 0, 0]);
  });

  it("guesses edges from edge tokens and edge group names", () => {
    const quad = withEdgeGroup(quadFixture(), "rim", [0, 1]);
    expect(guessesEdges(quad, "p1-2")).toBe(true);
    expect(guessesEdges(quad, "rim ^p0-1")).toBe(true);
    expect(guessesEdges(quad, "rim 0")).toBe(false);
    expect(guessesEdges(quad, "")).toBe(false);
    expect(groupClassWithEdges(quad, { group: "rim", grouptype: "guess" })).toBe("edge");
    const result = xform.run([quad], parmsOf(xform, { group: "rim", ty: 2 }));
    expect(ys(result.geometry)).toEqual([2, 2, 0, 0]);
  });

  it("leaves Blast's Group Type without Edges", () => {
    expect(groupClass(quadFixture(), { group: "p1-2", grouptype: "edges" })).toBe("primitive");
  });
});

describe("Attribute Wrangle with a Group", () => {
  it("runs the snippet only for the group's elements", () => {
    const result = attribWrangle.run([quadFixture()], parmsOf(attribWrangle, { group: "1-2", snippet: "@P.y = 5;" }));
    expect(result.problems).toEqual([]);
    expect(ys(result.geometry)).toEqual([0, 5, 5, 0]);
  });
});

describe("Copy to Points with Target Points", () => {
  it("copies only onto the points the pattern selects", () => {
    const cube = cubeFixture();
    const line = linePointsFixture(5);
    const result = copyToPoints.run([cube, line], parmsOf(copyToPoints, { targetgroup: "0 4" }));
    expect(result.problems).toEqual([]);
    expect(result.geometry.points.count).toBe(cube.points.count * 2);
    expect(result.geometry.primitives.count).toBe(cube.primitives.count * 2);
  });
});
