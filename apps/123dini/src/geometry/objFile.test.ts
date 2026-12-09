import { describe, expect, it } from "vitest";
import { cubeFixture, emptyGeometry, geometryFromArrays, quadFixture, writeObj } from "./index.js";

describe("writeObj", () => {
  it("writes points and a face, 1-based", () => {
    expect(writeObj(quadFixture())).toBe(["# 123dini", "v -0.5 0 -0.5", "v -0.5 0 0.5", "v 0.5 0 0.5", "v 0.5 0 -0.5", "f 1 2 3 4", ""].join("\n"));
  });

  it("writes nothing but the header for empty geometry, and loose points as v alone", () => {
    expect(writeObj(emptyGeometry())).toBe("# 123dini\n");
    expect(writeObj(geometryFromArrays({ points: [[1, 2, 3]] }))).toBe("# 123dini\nv 1 2 3\n");
  });

  it("writes open polylines and two-corner polygons as lines", () => {
    const geometry = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], polygons: [[0, 1, 2], [1, 2]], open: [0] });
    expect(writeObj(geometry).split("\n").slice(4, 6)).toEqual(["l 1 2 3", "l 2 3"]);
  });

  it("writes vertex uv as one vt per vertex and point N as one vn per point", () => {
    const geometry = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
      polygons: [[0, 1, 2]],
      vertexAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] } },
      pointAttributes: { N: { type: "vector", values: [[0, 0, 1], [0, 0, 1], [0, 0, 1]] } },
    });
    const lines = writeObj(geometry).split("\n");
    expect(lines.filter((line) => line.startsWith("vt "))).toEqual(["vt 0 0", "vt 1 0", "vt 0 1"]);
    expect(lines.filter((line) => line.startsWith("vn "))).toHaveLength(3);
    expect(lines).toContain("f 1/1/1 2/2/2 3/3/3");
  });

  it("writes p//n without uv, and leaves the geometry as it was", () => {
    const cube = cubeFixture();
    const geometry = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
      polygons: [[0, 1, 2]],
      vertexAttributes: { N: { type: "vector", values: [[0, 0, 1], [0, 0, 1], [0, 0, 1]] } },
    });
    expect(writeObj(geometry)).toContain("f 1//1 2//2 3//3");
    const before = Array.from(cube.points.attributes.get("P")?.type === "vector" ? (cube.points.attributes.get("P") as { values: Float32Array }).values : []);
    expect(writeObj(cube).split("\n").filter((line) => line.startsWith("f "))).toHaveLength(6);
    expect(Array.from((cube.points.attributes.get("P") as { values: Float32Array }).values)).toEqual(before);
  });
});
