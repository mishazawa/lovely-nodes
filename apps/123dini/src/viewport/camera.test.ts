import { vec3 } from "gl-matrix";
import { describe, expect, it } from "vitest";
import { cubeFixture, emptyGeometry } from "../geometry/index.js";
import { geometryBounds } from "./bounds.js";
import { cameraAxes, cameraEye, DEFAULT_CAMERA, dolly, frameBounds, pan, projectionMatrix, tumble, viewMatrix, type Camera } from "./camera.js";
import { applyGesture, gestureFor } from "./pointerGesture.js";

const front: Camera = { target: [0, 0, 0], distance: 10, yaw: 0, pitch: 0, fovY: Math.PI / 2 };

function closeTo(actual: readonly number[], expected: readonly number[]): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) expect(actual[i]).toBeCloseTo(expected[i] as number, 5);
}

describe("geometryBounds", () => {
  it("is the box around every point", () => {
    expect(geometryBounds(cubeFixture())).toEqual({ min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] });
  });
  it("is undefined with no points", () => {
    expect(geometryBounds(emptyGeometry())).toBeUndefined();
  });
});

describe("camera", () => {
  it("puts the eye on +Z at yaw 0, pitch 0, and above at positive pitch", () => {
    closeTo(cameraEye(front), [0, 0, 10]);
    closeTo(cameraEye({ ...front, pitch: Math.PI / 4 }), [0, 10 * Math.SQRT1_2, 10 * Math.SQRT1_2]);
  });

  it("maps the target to the view's centre and the eye to the view origin", () => {
    const camera = { ...DEFAULT_CAMERA, target: [1, 2, 3] as const };
    const view = viewMatrix(camera);
    const target = vec3.transformMat4(vec3.create(), [1, 2, 3], view);
    closeTo([target[0], target[1], target[2]], [0, 0, -camera.distance]);
  });

  it("keeps right and up orthogonal unit vectors facing away from the view direction", () => {
    const camera = { ...DEFAULT_CAMERA, yaw: 0.7, pitch: -0.4 };
    const { right, up } = cameraAxes(camera);
    const eye = cameraEye(camera);
    const forward = [camera.target[0] - eye[0], camera.target[1] - eye[1], camera.target[2] - eye[2]];
    expect(vec3.length(right)).toBeCloseTo(1);
    expect(vec3.length(up)).toBeCloseTo(1);
    expect(vec3.dot(right, up)).toBeCloseTo(0);
    expect(vec3.dot(right, forward as [number, number, number])).toBeCloseTo(0);
    expect(vec3.dot(up, forward as [number, number, number])).toBeCloseTo(0);
  });

  it("frames bounds: centre as target, the whole box in view", () => {
    const framed = frameBounds(front, { min: [0, 0, 0], max: [2, 2, 2] });
    expect(framed.target).toEqual([1, 1, 1]);
    // The bounding sphere fits inside the field of view.
    expect(Math.sin(framed.fovY / 2) * framed.distance).toBeGreaterThanOrEqual(Math.sqrt(3));
    expect(framed.yaw).toBe(front.yaw);
  });

  it("frames by the narrower side of a tall viewport", () => {
    const bounds = { min: [0, 0, 0], max: [2, 2, 2] } as const;
    expect(frameBounds(front, bounds, 0.5).distance).toBeGreaterThan(frameBounds(front, bounds, 1).distance);
    expect(frameBounds(front, bounds, 2).distance).toBe(frameBounds(front, bounds, 1).distance);
  });

  it("frames a single point at a usable distance", () => {
    expect(frameBounds(front, { min: [1, 1, 1], max: [1, 1, 1] }).distance).toBeGreaterThan(0.5);
  });

  it("tumbles: dragging right turns yaw, pitch stays below the pole", () => {
    expect(tumble(front, 100, 0).yaw).toBeLessThan(0);
    expect(tumble(front, 0, 1e6).pitch).toBeLessThan(Math.PI / 2);
    expect(tumble(front, 0, -1e6).pitch).toBeGreaterThan(-Math.PI / 2);
  });

  it("pans in the view plane so the content follows the pointer", () => {
    // fovY 90°, distance 10, height 200: the view is 20 units high, 0.1 per pixel.
    closeTo(pan(front, 10, 0, 200).target, [-1, 0, 0]);
    closeTo(pan(front, 0, 10, 200).target, [0, 1, 0]);
  });

  it("dollies by a factor, never through the target", () => {
    expect(dolly(front, -500).distance).toBeCloseTo(10 / Math.E);
    expect(dolly(front, 500).distance).toBeCloseTo(10 * Math.E);
    expect(dolly(front, -1e9).distance).toBeGreaterThan(0);
  });

  it("builds a perspective projection even for a zero-height viewport", () => {
    expect(Array.from(projectionMatrix(front, 0)).every(Number.isFinite)).toBe(true);
  });

  it("does not change the camera it is given", () => {
    const camera = { ...front };
    tumble(camera, 5, 5);
    pan(camera, 5, 5, 100);
    dolly(camera, 5);
    frameBounds(camera, undefined);
    expect(camera).toEqual(front);
  });
});

describe("pointer gestures", () => {
  const press = { button: 0, shiftKey: false, ctrlKey: false, metaKey: false };
  it("maps buttons and modifiers to gestures", () => {
    expect(gestureFor(press)).toBe("tumble");
    expect(gestureFor({ ...press, button: 1 })).toBe("pan");
    expect(gestureFor({ ...press, shiftKey: true })).toBe("pan");
    expect(gestureFor({ ...press, button: 2 })).toBe("dolly");
    expect(gestureFor({ ...press, ctrlKey: true })).toBe("dolly");
    expect(gestureFor({ ...press, button: 3 })).toBeUndefined();
  });
  it("dollies closer when dragging right", () => {
    expect(applyGesture(front, "dolly", 50, 0, 100).distance).toBeLessThan(front.distance);
  });
});
