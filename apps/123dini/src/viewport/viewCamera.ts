// The viewport's camera and the moves on it: frame, home, projection, axis views and the
// way back. Holds the camera and the axis memory behind a closure; the moves are the pure
// functions of camera.ts and axisViews.ts, and every change asks for a redraw.
import { backToFreeView, lookAlongAxis, NO_AXIS_MEMORY, type AxisMemory } from "./axisViews.js";
import type { Bounds } from "./bounds.js";
import { DEFAULT_CAMERA, frameBounds, homeCamera, withProjection, type Camera, type ViewAxis } from "./camera.js";

export type ViewCameraHost = {
  /** The view's width over its height. */
  readonly aspect: () => number;
  /** The bounds of everything shown, undefined when nothing is. */
  readonly bounds: () => Bounds | undefined;
  readonly redraw: () => void;
  /** Holds every camera to a constraint (the UV view's: looking straight down, orthographic). */
  readonly constrain?: (camera: Camera) => Camera;
};

export type ViewCamera = {
  get(): Camera;
  set(camera: Camera): void;
  /** Frame these bounds, else everything, keeping the angle. */
  frame(bounds?: Bounds): void;
  /** H: the default camera, everything framed. */
  home(): void;
  /** O: perspective ↔ orthographic, the target looking the same size. */
  toggleProjection(): void;
  /** Look along an axis, framing everything (Space+2/3/4, the gizmo). */
  lookAlong(axis: ViewAxis): void;
  /** Space+1: back to the free view before the last axis view. */
  backToFreeView(): void;
};

export function viewCamera(host: ViewCameraHost): ViewCamera {
  const constrain = host.constrain ?? ((next: Camera) => next);
  let camera: Camera = constrain(DEFAULT_CAMERA);
  let memory: AxisMemory = NO_AXIS_MEMORY;

  function set(next: Camera): void {
    camera = constrain(next);
    host.redraw();
  }

  return {
    get: () => camera,
    set,
    frame: (bounds) => set(frameBounds(camera, bounds ?? host.bounds(), host.aspect())),
    home: () => set(homeCamera(host.bounds(), host.aspect())),
    toggleProjection: () => set(withProjection(camera, camera.projection === "perspective" ? "orthographic" : "perspective")),
    lookAlong(axis) {
      const next = lookAlongAxis(memory, camera, axis, host.bounds(), host.aspect());
      memory = next.memory;
      set(next.camera);
    },
    backToFreeView() {
      const back = backToFreeView(memory);
      if (back === undefined) return;
      memory = back.memory;
      set(back.camera);
    },
  };
}
