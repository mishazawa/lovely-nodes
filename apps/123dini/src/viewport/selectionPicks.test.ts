import { describe, expect, it } from "vitest";
import { geometryEdges, geometryFromArrays } from "../geometry/index.js";
import { DEFAULT_CAMERA, type Camera } from "./camera.js";
import { projectPoints, screenView } from "./picking.js";
import { keptSelection, pickedSelection, withPairs } from "./selectionPicks.js";

/** Looking straight down -Z at the origin from distance 5. */
const FRONT: Camera = { ...DEFAULT_CAMERA, yaw: 0, pitch: 0, distance: 5, target: [0, 0, 0] };
const SIZE = { width: 200, height: 200 };

/** Two unit squares side by side in the XY plane, facing +Z: prim 0 left of x = 0, prim 1 right. */
function twoSquares() {
  return geometryFromArrays({
    points: [[-2, -0.5, 0], [-1, -0.5, 0], [-1, 0.5, 0], [-2, 0.5, 0], [1, -0.5, 0], [2, -0.5, 0], [2, 0.5, 0], [1, 0.5, 0]],
    polygons: [[0, 1, 2, 3], [4, 5, 6, 7]],
  });
}

/** Where a point lands on the 200 × 200 view, CSS pixels. */
function pixelOf(x: number, y: number): [number, number] {
  const probe = geometryFromArrays({ points: [[x, y, 0]], polygons: [] });
  const projected = projectPoints(probe, screenView(FRONT, SIZE.width, SIZE.height), SIZE.width, SIZE.height);
  return [projected[0] as number, projected[1] as number];
}

describe("pickedSelection", () => {
  it("picks the primitive under a click", () => {
    const [x, y] = pixelOf(1.5, 0);
    const picked = pickedSelection(twoSquares(), FRONT, { type: "primitive", elements: [] }, { x0: x, y0: y, x1: x, y1: y, ...SIZE }, "replace");
    expect(picked).toEqual({ type: "primitive", elements: [1] });
  });

  it("picks what a box covers, and adds to the picks so far", () => {
    const picked = pickedSelection(twoSquares(), FRONT, { type: "point", elements: [7] }, { x0: 0, y0: 0, x1: 100, y1: 200, ...SIZE }, "add");
    expect(picked).toEqual({ type: "point", elements: [0, 1, 2, 3, 7] });
  });

  it("a click on nothing clears the picks when it replaces them", () => {
    const picked = pickedSelection(twoSquares(), FRONT, { type: "primitive", elements: [0] }, { x0: 100, y0: 5, x1: 100, y1: 5, ...SIZE }, "replace");
    expect(picked.elements).toEqual([]);
  });
});

describe("withPairs", () => {
  it("adds each edge's point pair", () => {
    const geometry = twoSquares();
    const edges = geometryEdges(geometry);
    const chosen = withPairs(geometry, { type: "edge", elements: [0, 2] });
    expect(chosen.pairs).toEqual([edges[0], edges[1], edges[4], edges[5]]);
  });

  it("leaves points, primitives and a missing geometry as they are", () => {
    const points = { type: "point", elements: [1] } as const;
    expect(withPairs(twoSquares(), points)).toBe(points);
    const edges = { type: "edge", elements: [1] } as const;
    expect(withPairs(undefined, edges)).toBe(edges);
  });
});

describe("keptSelection", () => {
  const picked = { type: "primitive", elements: [1] } as const;

  it("keeps the picks while the counts hold", () => {
    expect(keptSelection(twoSquares(), twoSquares(), picked)).toBe(picked);
  });

  it("drops them, keeping the class, when the counts change or nothing was shown", () => {
    const one = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], polygons: [[0, 1, 2]] });
    expect(keptSelection(twoSquares(), one, picked)).toEqual({ type: "primitive", elements: [] });
    expect(keptSelection(undefined, twoSquares(), picked)).toEqual({ type: "primitive", elements: [] });
  });
});
