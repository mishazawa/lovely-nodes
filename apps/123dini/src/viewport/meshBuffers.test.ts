import { describe, expect, it } from "vitest";
import { cubeFixture, emptyGeometry, geometryFromArrays, gridFixture, linePointsFixture, quadFixture } from "../geometry/index.js";
import { DEFAULT_CURVE_COLOR, DEFAULT_FACE_COLOR, highlightBuffers, meshBuffers } from "./meshBuffers.js";

/** The `xyz` triples of a flat array, as plain arrays. */
function triples(values: Float32Array): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < values.length; i += 3) out.push([values[i] as number, values[i + 1] as number, values[i + 2] as number]);
  return out;
}

describe("meshBuffers", () => {
  it("cuts a quad into two triangles with one flat normal and the default colour", () => {
    const buffers = meshBuffers(quadFixture());
    const corners = triples(buffers.trianglePositions);
    expect(corners).toHaveLength(6);
    // Both triangles together use all four corners of the quad.
    expect(new Set(corners.map((c) => c.join(","))).size).toBe(4);
    expect(triples(buffers.triangleNormals)).toEqual(new Array(6).fill([0, 1, 0]));
    expect(Array.from(buffers.triangleColors.subarray(0, 3))).toEqual(Array.from(new Float32Array(DEFAULT_FACE_COLOR)));
    expect(buffers.edgePositions.length / 6).toBe(4);
    expect(buffers.loosePointPositions.length).toBe(0);
  });

  it("fills a concave polygon by ear clipping, inside its outline", () => {
    // An L of area 3 in the XY plane; a fan from corner 1 would cover the notch at (1.5, 1.5).
    const ell = geometryFromArrays({
      points: [[2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0], [0, 0, 0]],
      polygons: [[0, 1, 2, 3, 4, 5]],
    });
    const corners = triples(meshBuffers(ell).trianglePositions);
    expect(corners).toHaveLength(12);
    let area = 0;
    for (let t = 0; t < 4; t++) {
      const [a, b, c] = [corners[t * 3]!, corners[t * 3 + 1]!, corners[t * 3 + 2]!];
      area += ((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)) / 2;
    }
    expect(area).toBeCloseTo(3);
  });

  it("takes normals from N, the vertex one before the point one", () => {
    const tri = (extra: object) =>
      meshBuffers(geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2]], ...extra }));
    const pointN = tri({ pointAttributes: { N: { type: "vector", values: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } });
    expect(triples(pointN.triangleNormals)).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    const vertexN = tri({
      pointAttributes: { N: { type: "vector", values: [[1, 0, 0], [1, 0, 0], [1, 0, 0]] } },
      vertexAttributes: { N: { type: "vector", values: [[0, 1, 0], [0, 1, 0], [0, 1, 0]] } },
    });
    expect(triples(vertexN.triangleNormals)).toEqual(new Array(3).fill([0, 1, 0]));
    const floatN = tri({ pointAttributes: { N: { type: "float", values: [1, 1, 1] } } });
    expect(triples(floatN.triangleNormals)).toEqual(new Array(3).fill([0, 0, 1]));
  });

  it("colours corners by Cd of the vertex, point, primitive or detail, the first that has it", () => {
    const base = { points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2]] };
    const detail = meshBuffers(geometryFromArrays({ ...base, detailAttributes: { Cd: { type: "vector", values: [[1, 0, 0]] } } }));
    expect(triples(detail.triangleColors)).toEqual(new Array(3).fill([1, 0, 0]));
    const prim = meshBuffers(
      geometryFromArrays({
        ...base,
        primitiveAttributes: { Cd: { type: "vector", values: [[0, 1, 0]] } },
        detailAttributes: { Cd: { type: "vector", values: [[1, 0, 0]] } },
      }),
    );
    expect(triples(prim.triangleColors)).toEqual(new Array(3).fill([0, 1, 0]));
    const point = meshBuffers(
      geometryFromArrays({
        ...base,
        pointAttributes: { Cd: { type: "vector", values: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
        primitiveAttributes: { Cd: { type: "vector", values: [[1, 1, 1]] } },
      }),
    );
    expect(triples(point.triangleColors)).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  });

  it("draws an open polyline as coloured segments, never filled and without the closing edge", () => {
    const line = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]],
      polygons: [[0, 1, 2]],
      open: [0],
      pointAttributes: { Cd: { type: "vector", values: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
    });
    const buffers = meshBuffers(line);
    expect(buffers.trianglePositions.length).toBe(0);
    expect(buffers.edgePositions.length).toBe(0);
    expect(triples(buffers.curvePositions)).toEqual([[0, 0, 0], [1, 0, 0], [1, 0, 0], [1, 1, 0]]);
    expect(triples(buffers.curveColors)).toEqual([[1, 0, 0], [0, 1, 0], [0, 1, 0], [0, 0, 1]]);
    const plain = meshBuffers(geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0]], polygons: [[0, 1]], open: [0] }));
    expect(Array.from(plain.curveColors.subarray(0, 3))).toEqual(Array.from(new Float32Array(DEFAULT_CURVE_COLOR)));
  });

  it("gives a cube 12 outward-facing triangles and 12 edges, each shared edge once", () => {
    const buffers = meshBuffers(cubeFixture());
    expect(buffers.trianglePositions.length / 9).toBe(12);
    expect(buffers.edgePositions.length / 6).toBe(12);
    // Every normal points away from the centre: same sign as the corner it sits on.
    const corners = triples(buffers.trianglePositions);
    const normals = triples(buffers.triangleNormals);
    for (let i = 0; i < corners.length; i++) {
      const corner = corners[i] as number[];
      const normal = normals[i] as number[];
      expect(corner[0]! * normal[0]! + corner[1]! * normal[1]! + corner[2]! * normal[2]!).toBeCloseTo(0.5);
    }
  });

  it("shares interior edges of a grid", () => {
    // 3 × 3 points, 4 quads: 12 distinct edges.
    expect(meshBuffers(gridFixture(3, 3)).edgePositions.length / 6).toBe(12);
  });

  it("draws points no vertex refers to as loose points", () => {
    const buffers = meshBuffers(linePointsFixture(5));
    expect(buffers.trianglePositions.length).toBe(0);
    expect(buffers.edgePositions.length).toBe(0);
    expect(buffers.loosePointPositions.length / 3).toBe(5);
    expect(buffers.allPointPositions.length / 3).toBe(5);
  });

  it("draws a two-vertex polygon as one segment and does not fill it", () => {
    const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [5, 5, 5]], polygons: [[0, 1]] });
    const buffers = meshBuffers(line);
    expect(buffers.trianglePositions.length).toBe(0);
    expect(triples(buffers.edgePositions)).toEqual([[0, 0, 0], [1, 0, 0]]);
    expect(triples(buffers.loosePointPositions)).toEqual([[5, 5, 5]]);
  });

  it("has every point for the Points option, loose or not", () => {
    const buffers = meshBuffers(cubeFixture());
    expect(buffers.loosePointPositions.length).toBe(0);
    expect(buffers.allPointPositions.length / 3).toBe(8);
  });

  it("handles empty geometry", () => {
    const buffers = meshBuffers(emptyGeometry());
    expect(buffers.trianglePositions.length + buffers.edgePositions.length + buffers.loosePointPositions.length).toBe(0);
  });

  it("does not change the geometry", () => {
    const cube = cubeFixture();
    const before = Array.from((cube.points.attributes.get("P") as { values: Float32Array }).values);
    meshBuffers(cube);
    expect(Array.from((cube.points.attributes.get("P") as { values: Float32Array }).values)).toEqual(before);
  });
});

describe("highlightBuffers", () => {
  it("triangulates the selected primitives and skips numbers past the end", () => {
    const cube = cubeFixture();
    const highlight = highlightBuffers(cube, "primitive", [0, 2, 99]);
    expect(highlight.trianglePositions.length).toBe(2 * 2 * 3 * 3);
    expect(highlight.pointPositions.length).toBe(0);
  });

  it("gives the positions of the selected points", () => {
    const highlight = highlightBuffers(quadFixture(), "point", [1, 7]);
    expect(Array.from(highlight.pointPositions)).toEqual([-0.5, 0, 0.5]);
  });

  it("highlights a selected open polyline as lines", () => {
    const line = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], polygons: [[0, 1, 2]], open: [0] });
    const highlight = highlightBuffers(line, "primitive", [0]);
    expect(highlight.trianglePositions.length).toBe(0);
    expect(triples(highlight.linePositions)).toEqual([[0, 0, 0], [1, 0, 0], [1, 0, 0], [1, 1, 0]]);
  });
});

describe("highlightBuffers of edges", () => {
  it("draws each picked edge as a line between its points", () => {
    const cube = cubeFixture();
    const highlight = highlightBuffers(cube, "edge", [0, 99]);
    // Edge 0 is points 0 and 1.
    expect(Array.from(highlight.linePositions)).toEqual([-0.5, -0.5, -0.5, 0.5, -0.5, -0.5]);
    expect(highlight.trianglePositions).toHaveLength(0);
  });
});
