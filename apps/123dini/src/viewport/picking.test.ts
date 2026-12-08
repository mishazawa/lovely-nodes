import { describe, expect, it } from "vitest";
import { cubeFixture, geometryFromArrays } from "../geometry/index.js";
import { DEFAULT_CAMERA, type Camera } from "./camera.js";
import {
  applyPick,
  cameraRay,
  pickModeFor,
  pickPoint,
  numberLabels,
  pickPrimitive,
  pointsInRect,
  primitivesInRect,
  projectPoints,
  viewProjection,
} from "./picking.js";

/** Looking straight down -Z at the origin from distance 5. */
const FRONT: Camera = { ...DEFAULT_CAMERA, yaw: 0, pitch: 0, distance: 5, target: [0, 0, 0] };
const W = 200;
const H = 200;

/** Two unit squares side by side in the XY plane, facing +Z: prim 0 left of x = 0, prim 1 right. */
function twoSquares() {
  return geometryFromArrays({
    points: [[-2, -0.5, 0], [-1, -0.5, 0], [-1, 0.5, 0], [-2, 0.5, 0], [1, -0.5, 0], [2, -0.5, 0], [2, 0.5, 0], [1, 0.5, 0]],
    polygons: [[0, 1, 2, 3], [4, 5, 6, 7]],
  });
}

describe("cameraRay", () => {
  it("goes from the eye through the centre pixel towards the target", () => {
    const ray = cameraRay(FRONT, W, H, W / 2, H / 2);
    expect(ray.origin.map((x) => Math.round(x * 1e6) / 1e6)).toEqual([0, 0, 5]);
    expect(ray.direction.map((x) => Math.round(x * 1e6) / 1e6)).toEqual([0, 0, -1]);
  });
});

describe("pickPrimitive", () => {
  it("hits the primitive under the pixel, and nothing between them", () => {
    const geometry = twoSquares();
    const left = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    // The pixel of the left square's centre (-1.5, 0, 0).
    const leftCentre = [((left[0] as number) + (left[3] as number)) / 2, H / 2];
    expect(pickPrimitive(geometry, cameraRay(FRONT, W, H, leftCentre[0] as number, leftCentre[1] as number))).toBe(0);
    expect(pickPrimitive(geometry, cameraRay(FRONT, W, H, W - (leftCentre[0] as number), H / 2))).toBe(1);
    expect(pickPrimitive(geometry, cameraRay(FRONT, W, H, W / 2, H / 2))).toBe(-1);
  });

  it("takes the nearest of the primitives along the ray", () => {
    const cube = cubeFixture();
    const hit = pickPrimitive(cube, cameraRay(FRONT, W, H, W / 2, H / 2));
    // The face nearest the eye at +Z: all its points have z = 0.5.
    const p = cube.points.attributes.get("P");
    if (p === undefined || p.type === "string") throw new Error("no P");
    const zs = Array.from(cube.vertexPoint.subarray(cube.primStart[hit] as number, cube.primStart[hit + 1] as number)).map((point) => p.values[point * 3 + 2]);
    expect(zs.every((z) => z === 0.5)).toBe(true);
  });
});

describe("points and boxes", () => {
  it("picks the projected point within the radius", () => {
    const geometry = twoSquares();
    const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    const x = projected[0] as number;
    const y = projected[1] as number;
    expect(pickPoint(projected, x + 2, y - 2, 6)).toBe(0);
    expect(pickPoint(projected, W / 2, H / 2, 6)).toBe(-1);
  });

  it("takes the points and the primitives whose centre falls in a box", () => {
    const geometry = twoSquares();
    const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    const leftHalf = { x0: 0, y0: 0, x1: W / 2, y1: H };
    expect(pointsInRect(projected, leftHalf)).toEqual([0, 1, 2, 3]);
    expect(primitivesInRect(geometry, projected, leftHalf)).toEqual([0]);
    expect(primitivesInRect(geometry, projected, { x0: W, y0: H, x1: 0, y1: 0 })).toEqual([0, 1]);
  });
});

describe("applyPick", () => {
  it("replaces, adds, toggles and removes", () => {
    expect(applyPick([1, 2], [5, 3], "replace")).toEqual([3, 5]);
    expect(applyPick([1, 2], [2, 3], "add")).toEqual([1, 2, 3]);
    expect(applyPick([1, 2], [2, 3], "toggle")).toEqual([1, 3]);
    expect(applyPick([1, 2], [2, 3], "remove")).toEqual([1]);
  });

  it("reads the mode from the modifier keys", () => {
    expect(pickModeFor({ shiftKey: false, ctrlKey: false, metaKey: false })).toBe("replace");
    expect(pickModeFor({ shiftKey: true, ctrlKey: false, metaKey: false })).toBe("add");
    expect(pickModeFor({ shiftKey: false, ctrlKey: false, metaKey: true })).toBe("toggle");
    expect(pickModeFor({ shiftKey: true, ctrlKey: true, metaKey: false })).toBe("remove");
  });
});

describe("numberLabels", () => {
  it("labels points and primitive centres in view, up to the limit", () => {
    const geometry = twoSquares();
    const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    expect(numberLabels(geometry, "point", projected, W, H, 100).map((label) => label.text)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7"]);
    expect(numberLabels(geometry, "point", projected, W, H, 3)).toHaveLength(3);
    const prims = numberLabels(geometry, "primitive", projected, W, H, 100);
    expect(prims.map((label) => label.text)).toEqual(["0", "1"]);
    expect(prims[0]?.y).toBeCloseTo(H / 2);
  });

  it("leaves out what is outside the viewport", () => {
    const geometry = twoSquares();
    const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    expect(numberLabels(geometry, "point", projected, W / 2, H, 100).map((label) => label.text)).toEqual(["0", "1", "2", "3"]);
  });
});
