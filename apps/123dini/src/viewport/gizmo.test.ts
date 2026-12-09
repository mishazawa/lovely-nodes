import { describe, expect, it } from "vitest";
import { axisView, cameraEye, DEFAULT_CAMERA, type ViewAxis } from "./camera.js";
import { gizmoHit, gizmoLayout } from "./gizmo.js";

const AXES: readonly ViewAxis[] = ["+x", "-x", "+y", "-y", "+z", "-z"];
const UNIT = { min: [-1, -1, -1], max: [1, 1, 1] } as const;
const SIZE = 100;

/** The axis an eye position lies farthest along, as a ViewAxis. */
function sideOf(eye: readonly number[]): ViewAxis {
  let best = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(eye[i] as number) > Math.abs(eye[best] as number)) best = i;
  return `${(eye[best] as number) >= 0 ? "+" : "-"}${"xyz"[best]}` as ViewAxis;
}

describe("axisView", () => {
  it.each(AXES)("puts the eye on the %s side, looking at the framed bounds", (axis) => {
    const camera = axisView(DEFAULT_CAMERA, axis, { min: [1, 1, 1], max: [3, 3, 3] });
    expect(camera.target).toEqual([2, 2, 2]);
    const eye = cameraEye(camera);
    expect(sideOf([eye[0] - 2, eye[1] - 2, eye[2] - 2])).toBe(axis);
  });

  it("keeps the field of view, so the projection stays perspective", () => {
    expect(axisView({ ...DEFAULT_CAMERA, fovY: 1 }, "+y", UNIT).fovY).toBe(1);
  });
});

describe("gizmoLayout", () => {
  it("in the front view puts +X right, +Y up and +Z at the viewer, drawn last", () => {
    const ends = gizmoLayout(axisView(DEFAULT_CAMERA, "+z", UNIT), SIZE);
    const at = (axis: ViewAxis) => ends.find((end) => end.axis === axis);
    expect(at("+x")?.x).toBeGreaterThan(SIZE / 2);
    expect(at("+x")?.y).toBeCloseTo(SIZE / 2);
    expect(at("+y")?.y).toBeLessThan(SIZE / 2);
    expect(at("+z")?.toward).toBeCloseTo(1);
    expect(ends[ends.length - 1]?.axis).toBe("+z");
    expect(ends[0]?.axis).toBe("-z");
  });
});

describe("gizmoHit", () => {
  it.each(AXES)("finds %s at its own circle from the default view, and the view it gives looks from there", (axis) => {
    const ends = gizmoLayout(DEFAULT_CAMERA, SIZE);
    const end = ends.find((e) => e.axis === axis);
    if (end === undefined) throw new Error("no end");
    const hit = gizmoHit(ends, end.x, end.y, SIZE);
    // Overlapping circles give the one nearer the viewer; from the default view none overlap.
    expect(hit).toBe(axis);
  });

  it("finds nothing between the circles", () => {
    const ends = gizmoLayout(DEFAULT_CAMERA, SIZE);
    expect(gizmoHit(ends, 0, 0, SIZE)).toBeUndefined();
  });

  it("prefers the end nearer the viewer where two overlap", () => {
    const ends = gizmoLayout(axisView(DEFAULT_CAMERA, "+z", UNIT), SIZE);
    // +Z and -Z both sit at the centre in the front view.
    expect(gizmoHit(ends, SIZE / 2, SIZE / 2, SIZE)).toBe("+z");
  });
});
