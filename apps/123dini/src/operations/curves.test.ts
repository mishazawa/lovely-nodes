// Line and Curve: counts, topology (open or closed) and positions on small inputs.
import { describe, expect, it } from "vitest";
import { checkGeometry, positions, readAttributeRow, type Geometry } from "../geometry/index.js";
import { curve, parseCoords } from "./curve.js";
import type { Operation, Parms } from "./declaration.js";
import { line } from "./line.js";

function run(operation: Operation, overrides: Parms = {}) {
  const parms: Record<string, string | number | boolean> = {};
  for (const parm of operation.declaration.parms) parms[parm.name] = parm.default;
  return operation.run([], { ...parms, ...overrides });
}

function rows(geometry: Geometry): number[][] {
  const p = positions(geometry);
  return Array.from({ length: geometry.points.count }, (_, i) => readAttributeRow(p, i) as number[]);
}

describe("line", () => {
  it("makes by default one open polyline of two points from the origin up +Y", () => {
    const { geometry, problems } = run(line);
    expect(problems).toEqual([]);
    expect(checkGeometry(geometry)).toEqual([]);
    expect(rows(geometry)).toEqual([[0, 0, 0], [0, 1, 0]]);
    expect([...geometry.primStart]).toEqual([0, 2]);
    expect([...geometry.primClosed]).toEqual([0]);
  });

  it("spaces its points evenly over the length, whatever the direction's length", () => {
    const { geometry } = run(line, { originx: 1, dirx: 2, diry: 0, dist: 3, points: 4 });
    expect(rows(geometry)).toEqual([[1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0]]);
    expect([...geometry.vertexPoint]).toEqual([0, 1, 2, 3]);
  });

  it("makes one point for fewer than two, and warns of a zero direction", () => {
    expect(rows(run(line, { points: 0 }).geometry)).toEqual([[0, 0, 0]]);
    const zero = run(line, { diry: 0, points: 3 });
    expect(rows(zero.geometry)).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
    expect(zero.problems).toHaveLength(1);
  });
});

describe("curve", () => {
  it("makes an open polyline through the listed points", () => {
    const { geometry, problems } = run(curve, { coords: "0,0,0 1,0,0  1,2,3" });
    expect(problems).toEqual([]);
    expect(checkGeometry(geometry)).toEqual([]);
    expect(rows(geometry)).toEqual([[0, 0, 0], [1, 0, 0], [1, 2, 3]]);
    expect([...geometry.primClosed]).toEqual([0]);
  });

  it("closes it with Close", () => {
    expect([...run(curve, { close: true }).geometry.primClosed]).toEqual([1]);
  });

  it("makes nothing from no points", () => {
    const { geometry } = run(curve, { coords: "  " });
    expect([geometry.points.count, geometry.primitives.count]).toEqual([0, 0]);
    expect(checkGeometry(geometry)).toEqual([]);
  });
});

describe("parseCoords", () => {
  it("fills missing components with 0 and skips entries that are not points", () => {
    const { positions: p, problems } = parseCoords("1 2,3 a,1,1 1,2,3,4 ,5,");
    expect(p).toEqual([1, 0, 0, 2, 3, 0, 0, 5, 0]);
    expect(problems).toHaveLength(2);
  });
});
