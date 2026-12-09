import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { dividePolygons } from "./dividePolygons.js";
import { positions, type Geometry } from "./geometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { polygonNormal } from "./polygonNormal.js";

/** Sides per primitive. */
function sides(geometry: Geometry): number[] {
  return Array.from({ length: geometry.primitives.count }, (_, prim) => (geometry.primStart[prim + 1] as number) - (geometry.primStart[prim] as number));
}

/** Total area of the primitives facing +Z (Newell's z over two). */
function areaZ(geometry: Geometry): number {
  const p = positions(geometry).values;
  let total = 0;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = geometry.primStart[prim] as number;
    const end = geometry.primStart[prim + 1] as number;
    for (let v = start; v < end; v++) {
      const a = (geometry.vertexPoint[v] as number) * 3;
      const b = (geometry.vertexPoint[v + 1 < end ? v + 1 : start] as number) * 3;
      total += ((p[a] as number) * (p[b + 1] as number) - (p[b] as number) * (p[a + 1] as number)) / 2;
    }
  }
  return total;
}

// An L (area 3, concave), a convex hexagon, and an open polyline.
const shapes = geometryFromArrays({
  points: [
    [0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0],
    [5, 0, 0], [6, 0, 0], [6.5, 1, 0], [6, 2, 0], [5, 2, 0], [4.5, 1, 0],
  ],
  polygons: [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11], [0, 1, 2]],
  open: [2],
  vertexAttributes: { id: { type: "int", values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] } },
  primitiveAttributes: { name: { type: "int", values: [100, 200, 300] } },
});

describe("dividePolygons", () => {
  it("triangulates with Maximum Edges 3, keeping the area, facing and order; polylines stay", () => {
    const result = dividePolygons(shapes, { maxEdges: 3 });
    expect(checkGeometry(result)).toEqual([]);
    expect(sides(result)).toEqual([3, 3, 3, 3, 3, 3, 3, 3, 3]);
    expect([...result.primClosed]).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 0]);
    // The polyline's area term is excluded by taking the closed pieces only: L (3) + hexagon (3).
    const closed = { ...result, primitives: { ...result.primitives, count: 8 }, primStart: result.primStart.subarray(0, 9) };
    expect(areaZ(closed)).toBeCloseTo(6);
    const p = positions(result).values;
    for (let prim = 0; prim < 8; prim++) {
      expect(polygonNormal(p, result.vertexPoint, result.primStart[prim] as number, result.primStart[prim + 1] as number)[2]).toBeCloseTo(1);
    }
    const name = result.primitives.attributes.get("name");
    expect(name?.type === "int" ? [...name.values] : []).toEqual([100, 100, 100, 100, 200, 200, 200, 200, 300]);
    // Every new vertex copies one of the input's vertices (id is the input's vertex number), point and all.
    const id = result.vertices.attributes.get("id");
    if (id?.type !== "int") throw new Error("no id");
    for (let v = 0; v < result.vertices.count; v++) expect(result.vertexPoint[v]).toBe(shapes.vertexPoint[id.values[v] as number]);
  });

  it("joins triangles into convex pieces up to Maximum Edges, and leaves convex polygons that fit alone", () => {
    const result = dividePolygons(shapes, { maxEdges: 6 });
    expect(checkGeometry(result)).toEqual([]);
    // The L becomes two convex quads; the hexagon stays whole.
    const s = sides(result);
    expect(s.slice(-2)).toEqual([6, 3]);
    expect(s.length - 2).toBe(2);
    expect(s.slice(0, 2).reduce((a, b) => a + b, 0)).toBe(8);
  });

  it("gives the input back when nothing needs dividing, and divides only the chosen primitives", () => {
    expect(dividePolygons(shapes, { maxEdges: 6, primitives: Uint8Array.of(0, 1, 1) })).toBe(shapes);
    expect(sides(dividePolygons(shapes, { maxEdges: 3, primitives: Uint8Array.of(0, 1, 0) }))).toEqual([6, 3, 3, 3, 3, 3]);
  });
});
