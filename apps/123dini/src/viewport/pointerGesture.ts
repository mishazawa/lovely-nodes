// Which camera move a pointer drag makes, from the button and the modifier keys. Pure,
// so the mapping is tested headless and the DOM edge only forwards events.
//   left drag             tumble
//   middle drag           pan      (also shift + left)
//   right drag            dolly    (also ctrl + left)
//   wheel                 dolly
import { dolly, pan, tumble, type Camera } from "./camera.js";

export type CameraGesture = "tumble" | "pan" | "dolly";

export type PointerButtons = {
  /** `PointerEvent.button` of the press: 0 left, 1 middle, 2 right. */
  readonly button: number;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
};

/** The gesture a press starts, or undefined for a button we do not use. */
export function gestureFor(press: PointerButtons): CameraGesture | undefined {
  if (press.button === 1) return "pan";
  if (press.button === 2) return "dolly";
  if (press.button !== 0) return undefined;
  if (press.shiftKey) return "pan";
  if (press.ctrlKey || press.metaKey) return "dolly";
  return "tumble";
}

/** The camera after a drag of (dx, dy) pixels in a viewport `height` pixels high. */
export function applyGesture(camera: Camera, gesture: CameraGesture, dx: number, dy: number, height: number): Camera {
  switch (gesture) {
    case "tumble":
      return tumble(camera, dx, dy);
    case "pan":
      return pan(camera, dx, dy, height);
    case "dolly":
      // Drag right or down to come closer, as in Houdini.
      return dolly(camera, -(dx + dy) * 2);
  }
}
