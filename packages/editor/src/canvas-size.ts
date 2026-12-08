import type { View, ViewportSize } from "./view.js";

/**
 * The canvas's own pixel size for an element of `size` CSS pixels on a screen
 * of `pixelRatio` (`devicePixelRatio`), so lines and text stay sharp on HiDPI
 * screens. At least one pixel each way.
 */
export function backingSize(size: ViewportSize, pixelRatio: number): ViewportSize {
  const ratio = pixelRatio > 0 ? pixelRatio : 1;
  return { width: Math.max(1, Math.round(size.width * ratio)), height: Math.max(1, Math.round(size.height * ratio)) };
}

/** The canvas transform `[a, b, c, d, e, f]` drawing network space through `view` on a canvas of `pixelRatio`. */
export function canvasTransform(view: View, pixelRatio: number): [number, number, number, number, number, number] {
  const ratio = pixelRatio > 0 ? pixelRatio : 1;
  const scale = view.scale * ratio;
  return [scale, 0, 0, scale, view.x * ratio, view.y * ratio];
}
