import { describe, expect, it } from "vitest";
import { checkGeometry } from "./checkGeometry.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import { polygonNormal } from "./polygonNormal.js";
import { positions } from "./geometry.js";
import { reversePrimitives } from "./reversePrimitives.js";

const shapes = geometryFromArrays({
  points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
  polygons: [[0, 1, 2, 3], [0, 1, 2]],
  open: [1],
  vertexAttributes: { id: { type: "int", values: [10, 11, 12, 13, 20, 21, 22] } },
  groups: { vertex: { first: [0, 4] } },
});

describe("reversePrimitives", () => {
  it("turns a polygon to face the other way, keeping its first vertex, and a polyline end for end", () => {
    const result = reversePrimitives(shapes);
    expect(checkGeometry(result)).toEqual([]);
    expect([...result.vertexPoint]).toEqual([0, 3, 2, 1, 2, 1, 0]);
    expect(polygonNormal(positions(result).values, result.vertexPoint, 0, 4)[2]).toBeCloseTo(-1);
  });

  it("moves vertex attributes and groups with their vertices", () => {
    const result = reversePrimitives(shapes);
    const id = result.vertices.attributes.get("id");
    expect(id?.type === "int" ? [...id.values] : []).toEqual([10, 13, 12, 11, 22, 21, 20]);
    expect([...(result.vertices.groups.get("first") ?? [])]).toEqual([1, 0, 0, 0, 0, 0, 1]);
  });

  it("reverses only the masked primitives, and gives the input back for none", () => {
    expect([...reversePrimitives(shapes, Uint8Array.of(0, 1)).vertexPoint]).toEqual([0, 1, 2, 3, 2, 1, 0]);
    expect(reversePrimitives(shapes, Uint8Array.of(0, 0))).toBe(shapes);
  });

  it("leaves the input unchanged", () => {
    reversePrimitives(shapes);
    expect([...shapes.vertexPoint]).toEqual([0, 1, 2, 3, 0, 1, 2]);
  });
});
