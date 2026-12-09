import { describe, expect, it } from "vitest";
import { computeDetailNormal, computePointNormals, computePrimitiveNormals, computeVertexNormals } from "./computeNormals.js";
import { cubeFixture, gridFixture } from "./fixtures.js";
import { geometryFromArrays } from "./geometryFromArrays.js";

function triples(values: Float32Array): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < values.length; i += 3) out.push([0, 1, 2].map((k) => Math.round((values[i + k] as number) * 1e4) / 1e4));
  return out;
}

const ANGLE = { weighting: "angle", cuspAngle: 60 } as const;
const S = Math.round((1 / Math.sqrt(3)) * 1e4) / 1e4;

describe("computeVertexNormals", () => {
  it("keeps a cube's edges hard under the cusp angle: every vertex takes its own face's normal", () => {
    const cube = cubeFixture();
    const vertices = triples(computeVertexNormals(cube, ANGLE));
    const faces = triples(computePrimitiveNormals(cube, {}));
    for (let v = 0; v < 24; v++) expect(vertices[v]).toEqual(faces[Math.floor(v / 4)]);
  });

  it("smooths across every edge at a cusp angle of 180", () => {
    const cube = cubeFixture();
    for (const n of triples(computeVertexNormals(cube, { weighting: "equal", cuspAngle: 180 }))) {
      expect(n.map(Math.abs)).toEqual([S, S, S]);
    }
  });

  it("gives a flat grid straight-up normals", () => {
    for (const n of triples(computeVertexNormals(gridFixture(3, 3), ANGLE))) expect(n).toEqual([0, 1, 0]);
  });

  it("gives a polyline's vertices their point's normal, zero away from faces", () => {
    const g = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [5, 5, 5]],
      polygons: [[0, 1, 2], [0, 3]],
      open: [1],
    });
    expect(triples(computeVertexNormals(g, ANGLE)).slice(3)).toEqual([[0, 0, 1], [0, 0, 0]]);
  });
});

// Point 0 is shared by a big face lying in XY (normal +Z, area 2) and a small one in YZ (normal +X, area 0.5).
const hinge = geometryFromArrays({
  points: [[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 1], [0, 1, 0]],
  polygons: [[0, 1, 2], [0, 4, 3]],
});

describe("computePointNormals", () => {
  it("weights each face equally, by corner angle or by area", () => {
    const equal = triples(computePointNormals(hinge, { weighting: "equal", cuspAngle: 60 }))[0] as number[];
    expect(equal[0]).toBeCloseTo(equal[2] as number, 3);
    const area = triples(computePointNormals(hinge, { weighting: "area", cuspAngle: 60 }))[0] as number[];
    expect(area[2]).toBeGreaterThan(area[0] as number);
    // Both corners at point 0 are right angles: the same as equal.
    expect(triples(computePointNormals(hinge, ANGLE))[0]).toEqual(equal);
  });

  it("leaves out faces not in `faces`, and points of no face are zero", () => {
    const only = triples(computePointNormals(hinge, { ...ANGLE, faces: Uint8Array.of(0, 1) }));
    expect(only[0]).toEqual([1, 0, 0]);
    expect(only[1]).toEqual([0, 0, 0]);
  });
});

describe("computePrimitiveNormals and computeDetailNormal", () => {
  it("give each closed face its normal, a polyline zero, and the detail the area-weighted mean", () => {
    const g = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2], [0, 1, 2]], open: [1] });
    expect(triples(computePrimitiveNormals(g, {}))).toEqual([[0, 0, 1], [0, 0, 0]]);
    const detail = triples(computeDetailNormal(hinge, {}))[0] as number[];
    expect(detail[2]).toBeGreaterThan(detail[0] as number);
    expect(Math.hypot(...detail)).toBeCloseTo(1, 3);
  });
});
