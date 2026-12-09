// Tests for the geometry helpers behind Transform, Merge and Copy to Points, and the
// polygonGeometry builder.
import { describe, expect, it } from "vitest";
import { readAttributeRow, type FloatAttribute } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { copyGeometry, pointInstanceMatrices } from "./copyGeometry.js";
import { cubeFixture, linePointsFixture, quadFixture } from "./fixtures.js";
import { getAttribute, positions, type Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { mergeGeometries } from "./mergeGeometries.js";
import { polygonGeometry } from "./polygonGeometry.js";
import { transformGeometry } from "./transformGeometry.js";
import { scaling, translation } from "./transformMatrix.js";

function pointRows(geometry: Geometry, name = "P"): number[][] {
  const attribute = getAttribute(geometry, "point", name) as FloatAttribute;
  const rows: number[][] = [];
  for (let i = 0; i < geometry.points.count; i++) rows.push(readAttributeRow(attribute, i));
  return rows;
}

function snapshot(geometry: Geometry) {
  return {
    p: Array.from(positions(geometry).values),
    vertexPoint: Array.from(geometry.vertexPoint),
    primStart: Array.from(geometry.primStart),
    points: geometry.points.attributes,
  };
}

const withNormals = geometryFromArrays({
  points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]],
  polygons: [[0, 1, 2]],
  pointAttributes: { N: { type: "vector", values: [[0, 0, 1], [0, 0, 1], [0, 0, 1]] } },
  primitiveAttributes: { N: { type: "vector", values: [[0, 0, 1]] } },
});

describe("polygonGeometry", () => {
  it("builds a valid geometry from typed arrays", () => {
    const geometry = polygonGeometry(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Int32Array([0, 1, 2]), new Int32Array([0, 3]));
    expect(checkGeometry(geometry)).toEqual([]);
    expect([geometry.points.count, geometry.vertices.count, geometry.primitives.count]).toEqual([3, 3, 1]);
  });
  it("rejects arrays that do not fit", () => {
    expect(() => polygonGeometry(new Float32Array(3), new Int32Array([1]), new Int32Array([0, 1]))).toThrow();
    expect(() => polygonGeometry(new Float32Array(3), new Int32Array([0]), new Int32Array([0, 2]))).toThrow();
  });
});

describe("transformGeometry", () => {
  it("moves P and turns N, sharing every other column", () => {
    const before = snapshot(withNormals);
    const moved = transformGeometry(withNormals, translation([1, 2, 3]));
    expect(pointRows(moved)).toEqual([[1, 2, 3], [2, 2, 3], [2, 3, 3]]);
    expect(moved.vertexPoint).toBe(withNormals.vertexPoint);
    expect(snapshot(withNormals)).toEqual(before);

    const squashed = transformGeometry(withNormals, scaling([1, 1, -1]));
    expect(pointRows(squashed, "N")).toEqual([[0, 0, -1], [0, 0, -1], [0, 0, -1]]);
    const primN = getAttribute(squashed, "primitive", "N") as FloatAttribute;
    expect(Array.from(primN.values)).toEqual([0, 0, -1]);
  });
});

describe("mergeGeometries", () => {
  it("appends elements and offsets topology", () => {
    const { geometry, conflicts } = mergeGeometries([quadFixture(), cubeFixture()]);
    expect(conflicts).toEqual([]);
    expect([geometry.points.count, geometry.vertices.count, geometry.primitives.count]).toEqual([12, 28, 7]);
    expect(geometry.vertexPoint[4]).toBe(4);
    expect(geometry.primStart[1]).toBe(4);
    expect(checkGeometry(geometry)).toEqual([]);
  });

  it("unions attributes and groups, filling defaults for elements without them", () => {
    const a = geometryFromArrays({
      points: [[0, 0, 0]],
      pointAttributes: { Cd: { type: "vector", values: [[1, 0, 0]], default: [1, 1, 1] }, name: { type: "string", values: ["a"] } },
      groups: { point: { picked: [0] } },
      detailAttributes: { id: { type: "int", values: [1] } },
    });
    const b = geometryFromArrays({
      points: [[1, 0, 0]],
      pointAttributes: { name: { type: "string", values: ["b"] }, w: { type: "float", values: [[0.5]] } },
      detailAttributes: { id: { type: "int", values: [2] } },
    });
    const { geometry } = mergeGeometries([a, b]);
    expect(pointRows(geometry, "Cd")).toEqual([[1, 0, 0], [1, 1, 1]]);
    expect(pointRows(geometry, "w")).toEqual([[0], [0.5]]);
    const name = getAttribute(geometry, "point", "name");
    expect([0, 1].map((row) => readAttributeRow(name as never, row))).toEqual(["a", "b"]);
    expect(Array.from(geometry.points.groups.get("picked") ?? [])).toEqual([1, 0]);
    expect(readAttributeRow(geometry.detail.attributes.get("id") as never, 0)).toBe(1);
  });

  it("reports an attribute whose type differs between inputs and keeps the first type", () => {
    const a = geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { v: { type: "float", values: [[2]] } } });
    const b = geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { v: { type: "int", values: [7] } } });
    const { geometry, conflicts } = mergeGeometries([a, b]);
    expect(conflicts).toHaveLength(1);
    expect(pointRows(geometry, "v")).toEqual([[2], [0]]);
  });

  it("gives back a single input itself and an empty geometry for none", () => {
    const quad = quadFixture();
    expect(mergeGeometries([quad]).geometry).toBe(quad);
    expect(mergeGeometries([]).geometry.points.count).toBe(0);
  });
});

describe("copyGeometry", () => {
  it("makes one moved copy per matrix, copy after copy", () => {
    const quad = quadFixture();
    const before = snapshot(quad);
    const copies = copyGeometry(quad, [translation([0, 0, 0]), translation([10, 0, 0])]);
    expect([copies.points.count, copies.vertices.count, copies.primitives.count]).toEqual([8, 8, 2]);
    expect(Array.from(copies.vertexPoint)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(pointRows(copies)[4]).toEqual([9.5, 0, -0.5]);
    expect(checkGeometry(copies)).toEqual([]);
    expect(snapshot(quad)).toEqual(before);
  });

  it("copies attributes and turns normals", () => {
    const copies = copyGeometry(withNormals, [scaling([1, 1, -1])]);
    expect(pointRows(copies, "N")[0]).toEqual([0, 0, -1]);
    expect(Array.from((getAttribute(withNormals, "point", "N") as FloatAttribute).values.slice(0, 3))).toEqual([0, 0, 1]);
  });

  it("makes nothing for no matrices", () => {
    expect(copyGeometry(cubeFixture(), []).points.count).toBe(0);
  });
});

describe("pointInstanceMatrices", () => {
  /** Where the matrix takes a point. */
  function place(m: readonly number[], p: readonly [number, number, number]): number[] {
    return [0, 1, 2].map((c) => p[0] * (m[c] as number) + p[1] * (m[4 + c] as number) + p[2] * (m[8 + c] as number) + (m[12 + c] as number));
  }

  it("moves to P and scales by pscale and scale", () => {
    const target = geometryFromArrays({
      points: [[1, 2, 3]],
      pointAttributes: { pscale: { type: "float", values: [[2]] }, scale: { type: "vector", values: [[1, 3, 1]] } },
    });
    const [m] = pointInstanceMatrices(target);
    expect(place(m as number[], [1, 1, 1])).toEqual([3, 8, 5]);
  });

  it("turns +Z to N, and prefers orient over N", () => {
    const byN = geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { N: { type: "vector", values: [[1, 0, 0]] } } });
    const [n] = pointInstanceMatrices(byN);
    const turned = place(n as number[], [0, 0, 1]);
    expect(turned[0]).toBeCloseTo(1);
    expect(turned[2]).toBeCloseTo(0);

    const half = Math.SQRT1_2;
    const both = geometryFromArrays({
      points: [[0, 0, 0]],
      pointAttributes: { N: { type: "vector", values: [[1, 0, 0]] }, orient: { type: "vector4", values: [[half, 0, 0, half]] } },
    });
    const [o] = pointInstanceMatrices(both);
    const byOrient = place(o as number[], [0, 1, 0]);
    expect(byOrient[2]).toBeCloseTo(1);
  });

  it("gives one matrix per point, ignoring attributes of another type", () => {
    const target = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0]], pointAttributes: { pscale: { type: "int", values: [5, 5] } } });
    const matrices = pointInstanceMatrices(target);
    expect(matrices).toHaveLength(2);
    expect(place(matrices[1] as number[], [1, 1, 1])).toEqual([2, 1, 1]);
    expect(pointInstanceMatrices(linePointsFixture(0))).toEqual([]);
  });
});
