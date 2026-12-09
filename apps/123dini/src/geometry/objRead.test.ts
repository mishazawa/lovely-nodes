import { describe, expect, it } from "vitest";
import { cubeFixture, getAttribute, getGroup, positions, readObj, writeObj } from "./index.js";

describe("readObj", () => {
  it("reads points, a face and an open line", () => {
    const { geometry, problems } = readObj("# a comment\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\nl 1 2\n");
    expect(problems).toEqual([]);
    expect(geometry.points.count).toBe(3);
    expect(geometry.primitives.count).toBe(2);
    expect(Array.from(geometry.primClosed)).toEqual([1, 0]);
    expect(Array.from(geometry.vertexPoint)).toEqual([0, 1, 2, 0, 1]);
  });

  it("reads negative indices, vt and vn as vertex uv and N", () => {
    const { geometry } = readObj("v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 0 1\nvn 0 0 1\nf -3/1/1 -2/2/1 -1/3/1\n");
    const uv = getAttribute(geometry, "vertex", "uv");
    const n = getAttribute(geometry, "vertex", "N");
    expect(uv?.type === "vector" ? Array.from(uv.values) : []).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(n?.type === "vector" ? Array.from(n.values.subarray(0, 3)) : []).toEqual([0, 0, 1]);
  });

  it("makes primitive groups of g and o names, and point Cd of colored points", () => {
    const { geometry } = readObj("v 0 0 0 1 0 0\nv 1 0 0 1 0 0\nv 0 1 0 0 1 0\ng roof 2nd\nf 1 2 3\no wall-a\nf 3 2 1\n");
    expect(Array.from(getGroup(geometry, "primitive", "roof") ?? [])).toEqual([1, 0]);
    expect(Array.from(getGroup(geometry, "primitive", "_2nd") ?? [])).toEqual([1, 0]);
    expect(Array.from(getGroup(geometry, "primitive", "wall_a") ?? [])).toEqual([0, 1]);
    expect(getAttribute(geometry, "point", "Cd")).toBeDefined();
  });

  it("skips broken faces and says so", () => {
    const { geometry, problems } = readObj("v 0 0 0\nv 1 0 0\nf 1 2\nf 1 2 9\nf 1 2 7\n");
    expect(geometry.primitives.count).toBe(0);
    expect(problems).toEqual(["skipped a face with fewer than three corners", "skipped 2 × a face naming a point that does not exist"]);
  });

  it("reads back what writeObj writes", () => {
    const cube = cubeFixture();
    const { geometry } = readObj(writeObj(cube));
    expect(Array.from(positions(geometry).values)).toEqual(Array.from(positions(cube).values));
    expect(Array.from(geometry.vertexPoint)).toEqual(Array.from(cube.vertexPoint));
  });
});
