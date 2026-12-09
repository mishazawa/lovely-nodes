import { describe, expect, it } from "vitest";
import { geometryBounds } from "./bounds.js";
import { axisView, cameraEye, DEFAULT_CAMERA, dolly, frameBounds, pan, withProjection, type Camera } from "./camera.js";
import { cameraRay, numberLabels, pickPrimitive, projectPoints, screenView } from "./picking.js";
import { cubeFixture, geometryFromArrays } from "../geometry/index.js";

const W = 400;
const H = 200;
/** Looking from +Z at the origin, orthographic, 4 units high. */
const FRONT_ORTHO: Camera = { ...DEFAULT_CAMERA, yaw: 0, pitch: 0, distance: 10, projection: "orthographic", orthoHeight: 4 };

/** Two points one behind the other, and one to the right. */
const trio = geometryFromArrays({ points: [[1, 0, 0], [1, 0, -5], [2, 1, 0]] });

describe("orthographic projection", () => {
  it("puts points at the same pixel whatever their depth, one unit = height / orthoHeight pixels", () => {
    const projected = projectPoints(trio, screenView(FRONT_ORTHO, W, H), W, H);
    expect(projected[0]).toBeCloseTo(W / 2 + 50);
    expect(projected[1]).toBeCloseTo(H / 2);
    expect(projected[3]).toBeCloseTo(projected[0] as number);
    expect(projected[6]).toBeCloseTo(W / 2 + 100);
    expect(projected[7]).toBeCloseTo(H / 2 - 50);
  });

  it("gives depths in front of the eye, farther behind", () => {
    const projected = projectPoints(trio, screenView(FRONT_ORTHO, W, H), W, H);
    expect(projected[2]).toBeCloseTo(10);
    expect(projected[5]).toBeCloseTo(15);
  });

  it("casts parallel rays along the view, from the pixel", () => {
    const a = cameraRay(FRONT_ORTHO, W, H, 10, 10);
    const b = cameraRay(FRONT_ORTHO, W, H, 300, 150);
    expect(a.direction[2]).toBeCloseTo(-1);
    expect(b.direction).toEqual(a.direction);
    expect(a.origin[0]).not.toBeCloseTo(b.origin[0]);
    // The ray through the centre hits the cube's front face.
    expect(pickPrimitive(cubeFixture(), cameraRay(FRONT_ORTHO, W, H, W / 2, H / 2))).toBeGreaterThanOrEqual(0);
  });

  it("frames a box so it fills the narrower side, with a margin", () => {
    const camera = frameBounds(FRONT_ORTHO, geometryBounds(cubeFixture()), W / H);
    const projected = projectPoints(cubeFixture(), screenView(camera, W, H), W, H);
    let top = Infinity, bottom = -Infinity;
    for (let i = 0; i < 8; i++) {
      top = Math.min(top, projected[i * 3 + 1] as number);
      bottom = Math.max(bottom, projected[i * 3 + 1] as number);
    }
    // The bounding sphere (radius √3/2) spans 1/1.1 of the height; the cube's face 1/√3 of that.
    expect(bottom - top).toBeCloseTo(H / 1.1 / Math.sqrt(3), 0);
  });

  it("zooms by the view height and pans by it", () => {
    const zoomed = dolly(FRONT_ORTHO, -500);
    expect(zoomed.distance).toBe(FRONT_ORTHO.distance);
    expect(zoomed.orthoHeight).toBeCloseTo(4 / Math.E);
    // Dragging 50 pixels of a 200-pixel-high view moves a 4-high view by 1 unit.
    expect(pan(FRONT_ORTHO, 50, 0, H).target[0]).toBeCloseTo(-1);
  });

  it("keeps the target's size when switching projection, both ways", () => {
    const ortho = withProjection(DEFAULT_CAMERA, "orthographic");
    expect(ortho.orthoHeight).toBeCloseTo(2 * DEFAULT_CAMERA.distance * Math.tan(DEFAULT_CAMERA.fovY / 2));
    const back = withProjection({ ...ortho, orthoHeight: ortho.orthoHeight * 2 }, "perspective");
    expect(back.projection).toBe("perspective");
    expect(back.distance).toBeCloseTo(DEFAULT_CAMERA.distance * 2);
  });

  it("is what an axis view uses; the top view looks straight down with -Z up on screen", () => {
    const top = axisView(DEFAULT_CAMERA, "+y", { min: [-1, -1, -1], max: [1, 1, 1] }, 1);
    expect(top.projection).toBe("orthographic");
    const eye = cameraEye(top);
    expect(eye[0]).toBeCloseTo(0);
    expect(eye[2]).toBeCloseTo(0);
    const projected = projectPoints(geometryFromArrays({ points: [[0, 0, -1], [1, 0, 0]] }), screenView(top, W, H), W, H);
    expect(projected[1]).toBeLessThan(H / 2);
    expect(projected[3]).toBeGreaterThan(W / 2);
  });

  it("labels a primitive at its centre with its depth", () => {
    const projected = projectPoints(cubeFixture(), screenView(FRONT_ORTHO, W, H), W, H);
    const labels = numberLabels(cubeFixture(), "primitive", projected, screenView(FRONT_ORTHO, W, H), W, H, 100);
    expect(labels).toHaveLength(6);
    const depths = labels.map((label) => label.depth).sort((a, b) => a - b);
    expect(depths[0]).toBeCloseTo(9.5);
    expect(depths[5]).toBeCloseTo(10.5);
  });
});
