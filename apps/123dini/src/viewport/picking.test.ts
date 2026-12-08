import { describe, expect, it } from "vitest";
import { cubeFixture, geometryFromArrays } from "../geometry/index.js";
import { DEFAULT_CAMERA, type Camera } from "./camera.js";
import {
  applyPick,
  cameraRay,
  edgesInRect,
  pickEdge,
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

  it("picks an open polyline near the click, but only with the click's pixels", () => {
    const line = geometryFromArrays({ points: [[-1, 0, 0], [1, 0, 0]], polygons: [[0, 1]], open: [0] });
    const projected = projectPoints(line, viewProjection(FRONT, W, H), W, H);
    const ray = cameraRay(FRONT, W, H, W / 2, H / 2 + 3);
    expect(pickPrimitive(line, ray)).toBe(-1);
    expect(pickPrimitive(line, ray, { projected, x: W / 2, y: H / 2 + 3, radius: 6 })).toBe(0);
    expect(pickPrimitive(line, ray, { projected, x: W / 2, y: H / 2 + 20, radius: 6 })).toBe(-1);
  });

  it("prefers a polyline in front of a face, the face in front of a polyline", () => {
    const scene = (lineZ: number) =>
      geometryFromArrays({
        points: [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [-1, 0, lineZ], [1, 0, lineZ]],
        polygons: [[0, 1, 2, 3], [4, 5]],
        open: [1],
      });
    for (const [z, expected] of [[0.5, 1], [-0.5, 0], [0, 1]] as const) {
      const geometry = scene(z);
      const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
      const hit = pickPrimitive(geometry, cameraRay(FRONT, W, H, W / 2, H / 2), { projected, x: W / 2, y: H / 2, radius: 6 });
      expect(hit).toBe(expected);
    }
  });

  it("hits a concave polygon only inside its outline", () => {
    // An L of the left, bottom and middle squares; the top-right square is the notch.
    const ell = geometryFromArrays({
      points: [[1, -1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0], [-1, 1, 0], [-1, -1, 0]],
      polygons: [[0, 1, 2, 3, 4, 5]],
    });
    const projected = projectPoints(ell, viewProjection(FRONT, W, H), W, H);
    const pixel = (point: number) => [projected[point * 3] as number, projected[point * 3 + 1] as number] as const;
    const [nx, ny] = [(pixel(1)[0] + pixel(2)[0]) / 2, (pixel(2)[1] + pixel(3)[1]) / 2];
    expect(pickPrimitive(ell, cameraRay(FRONT, W, H, nx, ny))).toBe(-1);
    const [ix, iy] = [(pixel(4)[0] + pixel(2)[0]) / 2, (pixel(2)[1] + pixel(5)[1]) / 2];
    expect(pickPrimitive(ell, cameraRay(FRONT, W, H, ix, iy))).toBe(0);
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
    expect(numberLabels(geometry, "point", projected, viewProjection(FRONT, W, H), W, H, 100).map((label) => label.text)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7"]);
    expect(numberLabels(geometry, "point", projected, viewProjection(FRONT, W, H), W, H, 3)).toHaveLength(3);
    const prims = numberLabels(geometry, "primitive", projected, viewProjection(FRONT, W, H), W, H, 100);
    expect(prims.map((label) => label.text)).toEqual(["0", "1"]);
    expect(prims[0]?.y).toBeCloseTo(H / 2);
  });

  it("leaves out what is outside the viewport", () => {
    const geometry = twoSquares();
    const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    expect(numberLabels(geometry, "point", projected, viewProjection(FRONT, W, H), W / 2, H, 100).map((label) => label.text)).toEqual(["0", "1", "2", "3"]);
  });
});

describe("pickEdge and edgesInRect", () => {
  it("picks the edge passing nearest the pixel, by its number in geometryEdges", () => {
    const geometry = twoSquares();
    const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    // The left square's right side (points 1 and 2) runs at x = -1; edges sort as 0-1, 0-3, 1-2, ….
    const [x, y] = [projected[1 * 3] as number, H / 2];
    expect(pickEdge(geometry, projected, x + 2, y, 8)).toBe(2);
    expect(pickEdge(geometry, projected, W / 2, H / 2, 8)).toBe(-1);
  });

  it("takes the edges whose midpoints are in the box", () => {
    const geometry = twoSquares();
    const projected = projectPoints(geometry, viewProjection(FRONT, W, H), W, H);
    // The right half of the view: the right square's four edges (4 to 7).
    expect(edgesInRect(geometry, projected, { x0: W / 2, y0: 0, x1: W, y1: H })).toEqual([4, 5, 6, 7]);
  });
});
