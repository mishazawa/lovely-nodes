// Box, Grid, Transform, Merge and Copy to Points: counts, topology, attribute values on
// small inputs, and inputs unchanged afterwards.
import { describe, expect, it } from "vitest";
import {
  checkGeometry,
  cubeFixture,
  geometryFromArrays,
  getAttribute,
  linePointsFixture,
  positions,
  quadFixture,
  readAttributeRow,
  type FloatAttribute,
  type Geometry,
} from "../geometry/index.js";
import { box } from "./box.js";
import { copyToPoints } from "./copytopoints.js";
import type { Operation, Parms } from "./declaration.js";
import { grid } from "./grid.js";
import { merge } from "./merge.js";
import { xform } from "./xform.js";

/** The declaration's defaults with `overrides` on top, as the cook passes them. */
function parmsOf(operation: Operation, overrides: Parms = {}): Parms {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of operation.declaration.parms) parms[parm.name] = parm.default;
  return { ...parms, ...overrides };
}

function run(operation: Operation, inputs: readonly (Geometry | undefined)[], overrides: Parms = {}) {
  return operation.run(inputs, parmsOf(operation, overrides));
}

function counts(geometry: Geometry): number[] {
  return [geometry.points.count, geometry.vertices.count, geometry.primitives.count];
}

function rows(geometry: Geometry): number[][] {
  const p = positions(geometry);
  return Array.from({ length: geometry.points.count }, (_, i) => readAttributeRow(p, i));
}

/** Sum over polygons of the Newell normal, per axis: tells which way faces point. */
function facing(geometry: Geometry): number[] {
  const p = positions(geometry).values;
  const total = [0, 0, 0];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim] as number;
    const end = geometry.primStart[prim + 1] as number;
    for (let v = start; v < end; v++) {
      const a = (geometry.vertexPoint[v] as number) * 3;
      const b = (geometry.vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
      total[0]! += ((p[a + 1] as number) - (p[b + 1] as number)) * ((p[a + 2] as number) + (p[b + 2] as number));
      total[1]! += ((p[a + 2] as number) - (p[b + 2] as number)) * ((p[a] as number) + (p[b] as number));
      total[2]! += ((p[a] as number) - (p[b] as number)) * ((p[a + 1] as number) + (p[b + 1] as number));
    }
  }
  return total;
}

function frozen(geometry: Geometry) {
  return { p: Array.from(positions(geometry).values), points: geometry.points.attributes, vertexPoint: Array.from(geometry.vertexPoint) };
}

describe("box", () => {
  it("makes 8 points, 6 outward quads, sized and centred", () => {
    const { geometry, problems } = run(box, [], { sizex: 2, ty: 1, scale: 2 });
    expect(problems).toEqual([]);
    expect(counts(geometry)).toEqual([8, 24, 6]);
    expect(checkGeometry(geometry)).toEqual([]);
    expect(rows(geometry)[0]).toEqual([-2, 0, -1]);
    expect(rows(geometry)[7]).toEqual([2, 2, 1]);
    // Every face points away from the centre (0, 1, 0).
    const p = positions(geometry).values;
    for (let prim = 0; prim < 6; prim++) {
      const one = geometryFromArrays({
        points: rows(geometry),
        polygons: [Array.from(geometry.vertexPoint.slice(prim * 4, prim * 4 + 4))],
      });
      const normal = facing(one);
      const centre = [0, 0, 0];
      for (let v = prim * 4; v < prim * 4 + 4; v++) for (let c = 0; c < 3; c++) centre[c]! += (p[(geometry.vertexPoint[v] as number) * 3 + c] as number) / 4;
      expect(normal[0]! * centre[0]! + normal[1]! * (centre[1]! - 1) + normal[2]! * centre[2]!).toBeGreaterThan(0);
    }
  });
});

describe("grid", () => {
  it("makes rows × columns points and (rows-1)(columns-1) quads on the ZX plane facing +Y", () => {
    const { geometry } = run(grid, [], { rows: 3, cols: 4, sizex: 3, sizey: 2 });
    expect(counts(geometry)).toEqual([12, 24, 6]);
    expect(checkGeometry(geometry)).toEqual([]);
    expect(rows(geometry)[0]).toEqual([-1.5, 0, -1]);
    expect(rows(geometry)[11]).toEqual([1.5, 0, 1]);
    const [x, y, z] = facing(geometry);
    expect(y).toBeGreaterThan(0);
    expect(x).toBeCloseTo(0);
    expect(z).toBeCloseTo(0);
  });

  it("faces +Z on the XY plane and +X on the YZ plane", () => {
    expect(facing(run(grid, [], { orient: "xy", rows: 2, cols: 2 }).geometry)[2]).toBeGreaterThan(0);
    expect(facing(run(grid, [], { orient: "yz", rows: 2, cols: 2 }).geometry)[0]).toBeGreaterThan(0);
  });

  it("makes points only with a single row or column", () => {
    expect(counts(run(grid, [], { rows: 1, cols: 5 }).geometry)).toEqual([5, 0, 0]);
    expect(counts(run(grid, [], { rows: 0, cols: 0 }).geometry)).toEqual([1, 0, 0]);
  });

  it("caps a huge grid with a warning", () => {
    const { geometry, problems } = run(grid, [], { rows: 100_000, cols: 100_000 });
    expect(geometry.points.count).toBeLessThanOrEqual(4_000_000);
    expect(problems[0]?.severity).toBe("warning");
  });
});

describe("xform", () => {
  it("translates, rotates and scales, leaving the input unchanged", () => {
    const quad = quadFixture();
    const before = frozen(quad);
    const moved = run(xform, [quad], { tx: 1, ry: 90, sx: 2 }).geometry;
    // (0.5, 0, 0.5): scale x → (1, 0, 0.5), rotate 90° about Y → (0.5, 0, -1), move → (1.5, 0, -1).
    const corner = rows(moved)[2] as number[];
    expect(corner[0]).toBeCloseTo(1.5);
    expect(corner[2]).toBeCloseTo(-1);
    expect(moved.vertexPoint).toBe(quad.vertexPoint);
    expect(frozen(quad)).toEqual(before);
  });

  it("reports a missing input", () => {
    expect(run(xform, [undefined]).problems[0]?.severity).toBe("error");
  });
});

describe("merge", () => {
  it("merges connected inputs in order, skipping empty slots", () => {
    const quad = quadFixture();
    const cube = cubeFixture();
    const before = frozen(cube);
    const { geometry, problems } = run(merge, [quad, undefined, cube, undefined]);
    expect(problems).toEqual([]);
    expect(counts(geometry)).toEqual([12, 28, 7]);
    expect(frozen(cube)).toEqual(before);
  });

  it("outputs nothing with nothing connected, and warns about attribute type conflicts", () => {
    expect(counts(run(merge, []).geometry)).toEqual([0, 0, 0]);
    const a = geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { v: { type: "float", values: [[1]] } } });
    const b = geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { v: { type: "vector", values: [[1, 2, 3]] } } });
    expect(run(merge, [a, b]).problems[0]?.severity).toBe("warning");
  });
});

describe("copytopoints", () => {
  it("puts a copy on every target point", () => {
    const quad = quadFixture();
    const targets = linePointsFixture(3);
    const before = frozen(targets);
    const { geometry, problems } = run(copyToPoints, [quad, targets]);
    expect(problems).toEqual([]);
    expect(counts(geometry)).toEqual([12, 12, 3]);
    expect(rows(geometry)[8]).toEqual([1.5, 0, -0.5]);
    expect(frozen(targets)).toEqual(before);
  });

  it("scales by pscale only while the transform toggle is on", () => {
    const targets = geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { pscale: { type: "float", values: [[2]] } } });
    expect(rows(run(copyToPoints, [quadFixture(), targets]).geometry)[0]).toEqual([-1, 0, -1]);
    expect(rows(run(copyToPoints, [quadFixture(), targets], { transform: false }).geometry)[0]).toEqual([-0.5, 0, -0.5]);
  });

  it("reports a missing input", () => {
    expect(run(copyToPoints, [quadFixture(), undefined]).problems[0]?.severity).toBe("error");
  });

  it("keeps source attributes on every copy", () => {
    const colored = geometryFromArrays({ points: [[0, 0, 0]], pointAttributes: { Cd: { type: "vector", values: [[1, 0, 0]] } } });
    const copies = run(copyToPoints, [colored, linePointsFixture(2)]).geometry;
    const cd = getAttribute(copies, "point", "Cd") as FloatAttribute;
    expect(Array.from(cd.values)).toEqual([1, 0, 0, 1, 0, 0]);
  });
});
