import { describe, expect, it } from "vitest";
import { createAttribute } from "./attribute.js";
import { checkGeometry } from "./checkGeometry.js";
import { positions, type Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { halfEdgeIndex } from "./halfEdges.js";
import { polygonNormal } from "./polygonNormal.js";
import { curveFrames, sectionsFromGeometry, sweepGeometry, type SweepOptions, type SweepSection } from "./sweep.js";
import { withAttribute } from "./withAttribute.js";

const plain: SweepOptions = { scale: 1, twist: 0, roll: 0, capEnds: false };

/** A circle of `n` points and radius `r`, counter-clockwise seen from +Z. */
function circle(n: number, r = 1): SweepSection {
  const points: number[] = [];
  for (let i = 0; i < n; i++) points.push(r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n), 0);
  return { points, closed: true };
}

function polyline(points: number[][], closed = false): Geometry {
  return geometryFromArrays({ points, polygons: [points.map((_, i) => i)], ...(closed ? {} : { open: [0] }) });
}

function isClosedSurface(geometry: Geometry): boolean {
  const index = halfEdgeIndex(geometry);
  for (let h = 0; h < geometry.vertices.count; h++) if (index.equivalentCount[h] !== 2) return false;
  return true;
}

const round = (values: readonly number[]) => values.map((v) => Math.round(v * 1000) / 1000 + 0);

describe("curveFrames", () => {
  it("keeps up on +Y along a curve in the XZ plane, with the side across it", () => {
    const frames = curveFrames([[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 2]], false);
    for (const y of frames.ys) expect(round(y)).toEqual([0, 1, 0]);
    expect(round(frames.zs[0]!)).toEqual([0, 0, 1]);
    expect(round(frames.xs[0]!)).toEqual([1, 0, 0]);
    expect(frames.length).toBeCloseTo(3);
  });

  it("gives orthonormal frames on a curve in space, and takes up where given", () => {
    const points: [number, number, number][] = [];
    for (let i = 0; i < 12; i++) points.push([Math.cos(i * 0.6), i * 0.3, Math.sin(i * 0.6)]);
    const frames = curveFrames(points, false);
    for (let i = 0; i < points.length; i++) {
      const [x, y, z] = [frames.xs[i]!, frames.ys[i]!, frames.zs[i]!];
      expect(x[0] * y[0] + x[1] * y[1] + x[2] * y[2]).toBeCloseTo(0);
      expect(y[0] * z[0] + y[1] * z[1] + y[2] * z[2]).toBeCloseTo(0);
      expect(Math.hypot(...y)).toBeCloseTo(1);
    }
    const up = curveFrames([[0, 0, 0], [0, 0, 1]], false, [[1, 0, 0], [1, 0, 0]]);
    expect(round(up.ys[1]!)).toEqual([1, 0, 0]);
  });
});

describe("sweepGeometry", () => {
  it("makes a tube of quads facing outward, closed with end caps", () => {
    const line = polyline([[0, 0, 0], [0, 0, 1], [0, 0, 2]]);
    const tube = sweepGeometry(line, [circle(4)], plain);
    expect(checkGeometry(tube)).toEqual([]);
    expect([tube.points.count, tube.primitives.count]).toEqual([12, 8]);
    const p = positions(tube).values;
    for (let prim = 0; prim < tube.primitives.count; prim++) {
      const start = tube.primStart[prim]!;
      const normal = polygonNormal(p, tube.vertexPoint, start, tube.primStart[prim + 1]!);
      const corner = tube.vertexPoint[start]! * 3;
      expect(normal[0]! * p[corner]! + normal[1]! * p[corner + 1]!).toBeGreaterThan(0);
    }
    const capped = sweepGeometry(line, [circle(4)], { ...plain, capEnds: true });
    expect(capped.primitives.count).toBe(10);
    expect(isClosedSurface(capped)).toBe(true);
  });

  it("closes into a ring along a closed backbone", () => {
    const loop: number[][] = [];
    for (let i = 0; i < 8; i++) loop.push([3 * Math.cos((i * Math.PI) / 4), 0.5 * Math.sin(i), 3 * Math.sin((i * Math.PI) / 4)]);
    const ring = sweepGeometry(polyline(loop, true), [circle(6, 0.5)], { ...plain, capEnds: true });
    expect(ring.primitives.count).toBe(48);
    expect(isClosedSurface(ring)).toBe(true);
  });

  it("twists the section over the curve and scales it", () => {
    const line = polyline([[0, 0, 0], [0, 0, 1]]);
    const ribbon: SweepSection = { points: [1, 0, 0, -1, 0, 0], closed: false };
    const result = sweepGeometry(line, [ribbon], { ...plain, twist: 90, scale: 2 });
    const p = Array.from(positions(result).values);
    expect(round(p.slice(0, 3))).toEqual([2, 0, 0]);
    expect(round(p.slice(6, 9))).toEqual([0, 2, 1]);
  });

  it("follows up on the backbone and sweeps every section primitive", () => {
    const line = withAttribute(polyline([[0, 0, 0], [0, 0, 1]]), "point", "up", createAttribute("vector", 2, [1, 0, 0]));
    const sections = sectionsFromGeometry(geometryFromArrays({ points: [[0, 1, 0], [0, -1, 0], [0, 2, 0], [0, 3, 0]], polygons: [[0, 1], [2, 3]], open: [0, 1] }));
    expect(sections).toHaveLength(2);
    const result = sweepGeometry(line, sections, plain);
    expect(result.primitives.count).toBe(2);
    expect(round(Array.from(positions(result).values.slice(0, 3)))).toEqual([1, 0, 0]);
  });
});
