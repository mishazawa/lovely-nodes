import { describe, expect, it } from "vitest";
import { cubeFixture, quadFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { projectUvs, vertexUvBase, type UvFrame, type UvProjection } from "./uvProject.js";
import type { Geometry } from "./geometry.js";

const FRAME: UvFrame = { center: [0, 0, 0], rotate: [0, 0, 0], rotateOrder: "xyz", size: [1, 1, 1] };

function project(geometry: Geometry, projection: UvProjection, frame: Partial<UvFrame> = {}, fixSeams = true, primitives?: Uint8Array): number[][] {
  const options = { projection, frame: { ...FRAME, ...frame }, fixSeams, ...(primitives === undefined ? {} : { primitives }) };
  const out = projectUvs(geometry, options, vertexUvBase(geometry));
  const rows: number[][] = [];
  for (let v = 0; v < geometry.vertices.count; v++) rows.push([out[v * 3] as number, out[v * 3 + 1] as number].map((x) => Math.round(x * 1000) / 1000));
  return rows;
}

describe("projectUvs", () => {
  it("planar maps a unit square facing Z onto 0..1", () => {
    const square = geometryFromArrays({ points: [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]], polygons: [[0, 1, 2, 3]] });
    expect(project(square, "planar")).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
  });

  it("planar follows the frame's centre, size and rotation", () => {
    const square = geometryFromArrays({ points: [[1, 1, 0], [3, 1, 0]], polygons: [[0, 1]] });
    expect(project(square, "planar", { center: [2, 1, 0], size: [2, 2, 1] })).toEqual([[0, 0.5], [1, 0.5]]);
    // The quad lies on XZ: turned 90° about X, the frame looks down Y.
    expect(project(quadFixture(), "planar", { rotate: [90, 0, 0] })).toEqual([[0, 0], [0, 1], [1, 1], [1, 0]]);
  });

  it("box projects each face of a cube along its own axis, whole and not mirrored", () => {
    const uv = project(cubeFixture(), "box");
    for (let face = 0; face < 6; face++) {
      const corners = uv.slice(face * 4, face * 4 + 4);
      expect(new Set(corners.map((c) => c.join(",")))).toEqual(new Set(["0,0", "1,0", "1,1", "0,1"]));
      // Counter-clockwise winding seen from outside stays counter-clockwise in uv.
      let area = 0;
      for (let i = 0; i < 4; i++) {
        const a = corners[i] as number[];
        const b = corners[(i + 1) % 4] as number[];
        area += (a[0] as number) * (b[1] as number) - (b[0] as number) * (a[1] as number);
      }
      expect(area).toBeGreaterThan(0);
    }
  });

  it("cylindrical wraps around Y and fixes a polygon across the seam", () => {
    // A quad straddling -Z (u = 0 / 1).
    const quad = geometryFromArrays({ points: [[-0.1, 0, -1], [0.1, 0, -1], [0.1, 1, -1], [-0.1, 1, -1]], polygons: [[0, 1, 2, 3]] });
    const fixed = project(quad, "cylindrical");
    const us = fixed.map((c) => c[0] as number);
    expect(Math.max(...us) - Math.min(...us)).toBeLessThan(0.1);
    expect(fixed.map((c) => c[1])).toEqual([0.5, 0.5, 1.5, 1.5]);
    const broken = project(quad, "cylindrical", {}, false).map((c) => c[0] as number);
    expect(Math.max(...broken) - Math.min(...broken)).toBeGreaterThan(0.9);
  });

  it("spherical gives the poles 0 and 1 in v and a pole corner the polygon's mean u", () => {
    const triangle = geometryFromArrays({ points: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], polygons: [[0, 1, 2]] });
    const [pole, front, side] = project(triangle, "spherical") as [number[], number[], number[]];
    expect(pole[1]).toBe(1);
    expect(front).toEqual([0.5, 0.5]);
    expect(side).toEqual([0.75, 0.5]);
    expect(pole[0]).toBe(0.625);
  });

  it("projects only the chosen primitives and keeps the uv of the rest", () => {
    const two = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [2, 0, 0]],
      polygons: [[0, 1, 2], [1, 3, 2]],
      vertexAttributes: { uv: { type: "vector", values: [[9, 9, 0], [9, 9, 0], [9, 9, 0], [7, 7, 0], [7, 7, 0], [7, 7, 0]] } },
    });
    const uv = project(two, "planar", {}, true, Uint8Array.from([0, 1]));
    expect(uv.slice(0, 3)).toEqual([[9, 9], [9, 9], [9, 9]]);
    expect(uv[3]).toEqual([1.5, 0.5]);
  });

  it("leaves the geometry unchanged", () => {
    const cube = cubeFixture();
    const before = Array.from(cube.points.attributes.get("P")?.type === "vector" ? (cube.points.attributes.get("P") as { values: Float32Array }).values : []);
    project(cube, "spherical");
    expect(Array.from((cube.points.attributes.get("P") as { values: Float32Array }).values)).toEqual(before);
  });
});

describe("vertexUvBase", () => {
  it("is the vertex uv, else each vertex's point uv, else zeros", () => {
    const byPoint = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2]], pointAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] } } });
    expect(Array.from(vertexUvBase(byPoint))).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(Array.from(vertexUvBase(quadFixture()))).toEqual(new Array(12).fill(0));
    const byVertex2 = geometryFromArrays({ points: [[0, 0, 0]], polygons: [[0]], vertexAttributes: { uv: { type: "vector2", values: [[0.25, 0.75]] } } });
    expect(Array.from(vertexUvBase(byVertex2))).toEqual([0.25, 0.75, 0]);
  });
});
