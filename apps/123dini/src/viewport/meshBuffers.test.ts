import { describe, expect, it } from "vitest";
import {
  cubeFixture,
  emptyGeometry,
  geometryFromArrays,
  gridFixture,
  linePointsFixture,
  normalizePairs,
  polygonNormal,
  positions,
  quadFixture,
  triangulate,
  type Geometry,
} from "../geometry/index.js";
import { cornerRow, cornerSource } from "./cornerAttributes.js";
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

  it("gives each triangle corner its vertex uv, else its point uv, and none without uv", () => {
    const base = { points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2]] };
    expect(meshBuffers(geometryFromArrays(base)).triangleUvs).toHaveLength(0);
    const byPoint = meshBuffers(geometryFromArrays({ ...base, pointAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] } } }));
    expect(byPoint.triangleUvs).toHaveLength(6);
    const pairs = (values: Float32Array) => Array.from({ length: values.length / 2 }, (_, i) => `${values[i * 2]},${values[i * 2 + 1]}`).sort();
    expect(pairs(byPoint.triangleUvs)).toEqual(["0,0", "0,1", "1,0"]);
    const byVertex = meshBuffers(
      geometryFromArrays({
        ...base,
        pointAttributes: { uv: { type: "vector", values: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] } },
        vertexAttributes: { uv: { type: "vector", values: [[0.5, 0.5, 0], [0.5, 0.5, 0], [0.5, 0.5, 0]] } },
      }),
    );
    expect(pairs(byVertex.triangleUvs)).toEqual(["0.5,0.5", "0.5,0.5", "0.5,0.5"]);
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

  it("gives the same triangles, normals, colours and edges as a plain per-corner reference", () => {
    for (const geometry of mixedGeometries()) {
      const buffers = meshBuffers(geometry);
      const expected = referenceBuffers(geometry);
      expect(Array.from(buffers.trianglePositions)).toEqual(Array.from(expected.trianglePositions));
      expect(Array.from(buffers.triangleNormals)).toEqual(Array.from(expected.triangleNormals));
      expect(Array.from(buffers.triangleColors)).toEqual(Array.from(expected.triangleColors));
      expect(Array.from(buffers.edgePositions)).toEqual(Array.from(expected.edgePositions));
    }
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

/**
 * Bumpy quads, a concave L, a triangle, a pentagon, an open polyline, a two-vertex
 * polygon and a loose point, without attributes and with each kind of `N` and `Cd`.
 */
function mixedGeometries(): Geometry[] {
  const points: number[][] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) points.push([c, Math.sin(c * 1.3 + r * 0.7), r]);
  const quads: number[][] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) quads.push([r * 4 + c, (r + 1) * 4 + c, (r + 1) * 4 + c + 1, r * 4 + c + 1]);
  const at = points.length;
  points.push([10, 0, 0], [12, 0, 0], [12, 1, 0], [11, 1, 0], [11, 2, 0], [10, 2, 0]);
  points.push([20, 0, 0], [21, 0, 1], [20, 1, 2]);
  points.push([30, 0, 0], [31, 0, 0], [31.5, 1, 0], [30.5, 2, 0], [29.5, 1, 0]);
  points.push([40, 0, 0], [41, 1, 0], [42, 0, 0]);
  points.push([50, 0, 0], [51, 0, 0]);
  points.push([60, 6, 6]);
  const polygons = [
    ...quads,
    [at, at + 1, at + 2, at + 3, at + 4, at + 5],
    [at + 6, at + 7, at + 8],
    [at + 9, at + 10, at + 11, at + 12, at + 13],
    [at + 14, at + 15, at + 16],
    [at + 17, at + 18],
  ];
  const open = [polygons.length - 2];
  const vertexCount = polygons.reduce((sum, polygon) => sum + polygon.length, 0);
  const vectors = (count: number, seed: number) => Array.from({ length: count }, (_, i) => [((i * 7 + seed) % 11) / 11, ((i * 3 + seed) % 5) / 5, ((i + seed) % 3) / 3]);
  const base = { points, polygons, open };
  return [
    geometryFromArrays(base),
    geometryFromArrays({ ...base, pointAttributes: { N: { type: "vector", values: vectors(points.length, 1) }, Cd: { type: "vector", values: vectors(points.length, 2) } } }),
    geometryFromArrays({ ...base, vertexAttributes: { N: { type: "vector", values: vectors(vertexCount, 3) }, Cd: { type: "vector", values: vectors(vertexCount, 4) } } }),
    geometryFromArrays({ ...base, primitiveAttributes: { Cd: { type: "vector", values: vectors(polygons.length, 5) } } }),
    geometryFromArrays({ ...base, detailAttributes: { Cd: { type: "vector", values: [[0.1, 0.2, 0.3]] } } }),
  ];
}

/** The triangle and edge buffers worked out the plain way: `triangulate`, then one lookup per corner. */
function referenceBuffers(geometry: Geometry) {
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  const { vertices, primitives } = triangulate(geometry);
  const normal = cornerSource(geometry, "N", ["vertex", "point"]);
  const color = cornerSource(geometry, "Cd", ["vertex", "point", "primitive", "detail"]);
  const trianglePositions = new Float32Array(vertices.length * 3);
  const triangleNormals = new Float32Array(vertices.length * 3);
  const triangleColors = new Float32Array(vertices.length * 3);
  for (let corner = 0; corner < vertices.length; corner++) {
    const vertex = vertices[corner] as number;
    const prim = primitives[Math.floor(corner / 3)] as number;
    const flat = polygonNormal(p, vertexPoint, primStart[prim] as number, primStart[prim + 1] as number);
    for (let k = 0; k < 3; k++) {
      trianglePositions[corner * 3 + k] = p[(vertexPoint[vertex] as number) * 3 + k] as number;
      triangleNormals[corner * 3 + k] = normal === undefined ? flat[k]! : (normal.values[cornerRow(normal, geometry, vertex, prim) * 3 + k] as number);
      triangleColors[corner * 3 + k] = color === undefined ? DEFAULT_FACE_COLOR[k]! : (color.values[cornerRow(color, geometry, vertex, prim) * 3 + k] as number);
    }
  }
  const pairs: number[] = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (primClosed[prim] === 0 || end - start < 2) continue;
    const last = end - start === 2 ? end - 1 : end;
    for (let v = start; v < last; v++) pairs.push(vertexPoint[v] as number, vertexPoint[v + 1 < end ? v + 1 : start] as number);
  }
  const ends = normalizePairs(pairs);
  const edgePositions = new Float32Array(ends.length * 3);
  for (let i = 0; i < ends.length; i++) for (let k = 0; k < 3; k++) edgePositions[i * 3 + k] = p[(ends[i] as number) * 3 + k] as number;
  return { trianglePositions, triangleNormals, triangleColors, edgePositions };
}
