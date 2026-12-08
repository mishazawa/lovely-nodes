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

/** Pixels a press may move and still count as a click, not a box or a drag. */
export const CLICK_SLOP = 4;

/** Whether a press from (x0, y0) let go at (x1, y1) is a click. */
export function isClick(x0: number, y0: number, x1: number, y1: number): boolean {
  return Math.hypot(x1 - x0, y1 - y0) < CLICK_SLOP;
}

/** How far a wheel step dollies, in pixels: lines and pages are rare, so they count as a fixed number of pixels. */
export function wheelPixels(deltaY: number, deltaMode: number): number {
  const scale = deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1;
  return deltaY * scale;
}

/** The pick box a select drag draws, in canvas CSS pixels; hidden while the drag is still a click. */
export function dragBox(x0: number, y0: number, x1: number, y1: number): { readonly hidden: boolean; readonly left: number; readonly top: number; readonly width: number; readonly height: number } {
  return { hidden: isClick(x0, y0, x1, y1), left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
}
