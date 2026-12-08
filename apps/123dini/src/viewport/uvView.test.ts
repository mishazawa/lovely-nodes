import { describe, expect, it } from "vitest";
import { geometryFromArrays, uvGeometry } from "../geometry/index.js";
import { picksToSource, picksToUv, uvCamera, uvGrid, uvHomeCamera } from "./uvView.js";

// Two triangles sharing the edge 1-2, cut apart in uv along it.
const source = geometryFromArrays({
  points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]],
  polygons: [[0, 1, 2], [1, 3, 2]],
  vertexAttributes: { uv: { type: "vector", values: [[0, 0, 0], [0.4, 0, 0], [0, 0.4, 0], [0.6, 0.2, 0], [0.6, 0.6, 0], [0.2, 0.6, 0]] } },
});
const uv = uvGeometry(source);

describe("uvView", () => {
  it("draws the 0..1 square and its tenths", () => {
    const grid = uvGrid();
    expect(grid.lines.length / 6).toBe(18);
    expect(grid.frame.length / 6).toBe(4);
  });

  it("keeps the camera looking down -Z in orthographic", () => {
    const home = uvHomeCamera(undefined, 1);
    expect([home.yaw, home.pitch, home.projection]).toEqual([0, 0, "orthographic"]);
    expect(home.target[0]).toBeCloseTo(0.5);
    const tumbled = uvCamera({ ...home, yaw: 1, pitch: 0.5, projection: "perspective" });
    expect([tumbled.yaw, tumbled.pitch, tumbled.projection]).toEqual([0, 0, "orthographic"]);
  });

  it("maps point picks to source points and back to every vertex on them", () => {
    expect(picksToSource(uv, source, { type: "point", elements: [1, 3] })).toEqual({ type: "point", elements: [1] });
    expect(picksToUv(uv, source, { type: "point", elements: [2] })).toEqual({ type: "point", elements: [2, 5] });
  });

  it("maps edge picks through their point pairs, both copies of a seam edge", () => {
    // geometryEdges: 0-1, 0-2, 1-2, 1-3, 2-3, so 1-2 is edge 2.
    const toUv = picksToUv(uv, source, { type: "edge", elements: [2] });
    expect(toUv.elements).toHaveLength(2);
    expect(picksToSource(uv, source, toUv)).toEqual({ type: "edge", elements: [2] });
  });

  it("passes primitive picks through", () => {
    const picks = { type: "primitive" as const, elements: [1] };
    expect(picksToSource(uv, source, picks)).toBe(picks);
    expect(picksToUv(uv, source, picks)).toBe(picks);
  });
});
