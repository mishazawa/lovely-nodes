import { describe, expect, it } from "vitest";
import { readAttributeRow } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { cubeFixture, FIXTURE_NAMES, fixtureByName, gridFixture, linePointsFixture, quadFixture } from "./fixtures.js";
import { positions, type Geometry } from "./geometry.js";
import { primVertexCount } from "./topology.js";

/** Unit Newell normal of a primitive: it points to the side from which the winding looks counter-clockwise. */
function faceNormal(g: Geometry, prim: number): number[] {
  const p = positions(g);
  const start = g.primStart[prim] as number;
  const count = primVertexCount(g, prim);
  const n = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const a = readAttributeRow(p, g.vertexPoint[start + i] as number);
    const b = readAttributeRow(p, g.vertexPoint[start + ((i + 1) % count)] as number);
    n[0] = (n[0] as number) + ((a[1] as number) - (b[1] as number)) * ((a[2] as number) + (b[2] as number));
    n[1] = (n[1] as number) + ((a[2] as number) - (b[2] as number)) * ((a[0] as number) + (b[0] as number));
    n[2] = (n[2] as number) + ((a[0] as number) - (b[0] as number)) * ((a[1] as number) + (b[1] as number));
  }
  const length = Math.hypot(n[0] as number, n[1] as number, n[2] as number);
  return n.map((value) => value / length + 0); // + 0 turns -0 into 0
}

/** Centroid of a primitive's points. */
function faceCenter(g: Geometry, prim: number): number[] {
  const p = positions(g);
  const start = g.primStart[prim] as number;
  const count = primVertexCount(g, prim);
  const c = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const a = readAttributeRow(p, g.vertexPoint[start + i] as number);
    for (let k = 0; k < 3; k++) c[k] = (c[k] as number) + (a[k] as number) / count;
  }
  return c;
}

describe("quadFixture", () => {
  it("is one quad of side 1 facing +Y", () => {
    const g = quadFixture();
    expect([g.points.count, g.vertices.count, g.primitives.count]).toEqual([4, 4, 1]);
    expect(faceNormal(g, 0)).toEqual([0, 1, 0]);
    expect(checkGeometry(g)).toEqual([]);
  });
});

describe("cubeFixture", () => {
  it("has 8 points, 6 quads and 24 vertices", () => {
    const g = cubeFixture();
    expect([g.points.count, g.vertices.count, g.primitives.count]).toEqual([8, 24, 6]);
    for (let prim = 0; prim < 6; prim++) expect(primVertexCount(g, prim)).toBe(4);
    expect(checkGeometry(g)).toEqual([]);
  });

  it("is a unit cube centred at the origin", () => {
    const values = [...positions(cubeFixture()).values];
    expect(new Set(values)).toEqual(new Set([-0.5, 0.5]));
    expect(values.reduce((sum, v) => sum + v, 0)).toBe(0);
  });

  it("winds every face counter-clockwise seen from outside", () => {
    const g = cubeFixture();
    for (let prim = 0; prim < 6; prim++) {
      const n = faceNormal(g, prim);
      const c = faceCenter(g, prim);
      // The normal is parallel to the centre direction and points the same way.
      expect((n[0] as number) * (c[0] as number) + (n[1] as number) * (c[1] as number) + (n[2] as number) * (c[2] as number)).toBeCloseTo(0.5);
    }
  });

  it("uses each point in exactly three faces", () => {
    const uses = new Array<number>(8).fill(0);
    for (const point of cubeFixture().vertexPoint) uses[point] = (uses[point] as number) + 1;
    expect(uses).toEqual(new Array(8).fill(3));
  });
});

describe("linePointsFixture", () => {
  it("places n points along X with no primitives", () => {
    const g = linePointsFixture(4);
    expect([g.points.count, g.vertices.count, g.primitives.count]).toEqual([4, 0, 0]);
    expect(readAttributeRow(positions(g), 3)).toEqual([3, 0, 0]);
    expect(linePointsFixture(-2).points.count).toBe(0);
    expect(checkGeometry(g)).toEqual([]);
  });
});

describe("gridFixture", () => {
  it("has rows × cols points and quads facing +Y", () => {
    const g = gridFixture(3, 4);
    expect([g.points.count, g.vertices.count, g.primitives.count]).toEqual([12, 24, 6]);
    for (let prim = 0; prim < 6; prim++) {
      const n = faceNormal(g, prim);
      expect(n[0]).toBeCloseTo(0);
      expect(n[1]).toBeGreaterThan(0);
      expect(n[2]).toBeCloseTo(0);
    }
    expect(checkGeometry(g)).toEqual([]);
  });

  it("spans 1 × 1 centred at the origin, columns along X, rows along Z", () => {
    const p = positions(gridFixture(3, 3));
    expect(readAttributeRow(p, 0)).toEqual([-0.5, 0, -0.5]);
    expect(readAttributeRow(p, 2)).toEqual([0.5, 0, -0.5]);
    expect(readAttributeRow(p, 8)).toEqual([0.5, 0, 0.5]);
  });

  it("gives points but no quads below 2 × 2", () => {
    const g = gridFixture(1, 3);
    expect([g.points.count, g.primitives.count]).toEqual([3, 0]);
    expect(gridFixture(0, 5).points.count).toBe(0);
  });
});

describe("fixtureByName", () => {
  it("builds every named fixture", () => {
    for (const name of FIXTURE_NAMES) expect(checkGeometry(fixtureByName(name))).toEqual([]);
  });
});
