// Which camera move a pointer drag makes, from the button and the modifier keys. Pure,
// so the mapping is tested headless and the DOM edge only forwards events.
// View mode (the default, Esc):
//   left drag             tumble
//   middle drag           pan      (also shift + left)
//   right drag            dolly    (also ctrl + left)
//   wheel                 dolly
// Select mode (S): left click or drag picks (Shift adds, Ctrl/Cmd toggles,
// Ctrl+Shift removes); Alt + left tumbles; middle, right and the wheel as in view mode.
import { dolly, pan, tumble, type Camera } from "./camera.js";

export type CameraGesture = "tumble" | "pan" | "dolly";

/** What a press starts: a camera move, or a pick (select mode). */
export type PressGesture = CameraGesture | "select";

export type PointerButtons = {
  /** `PointerEvent.button` of the press: 0 left, 1 middle, 2 right. */
  readonly button: number;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey?: boolean;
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

/** The gesture a press starts in select mode: left picks unless Alt is held (Alt + left tumbles). */
export function selectModeGestureFor(press: PointerButtons): PressGesture | undefined {
  if (press.button === 0) return press.altKey === true ? "tumble" : "select";
  return gestureFor(press);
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
