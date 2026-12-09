// Which numbers the mesh hides (ADR 0018): each label's distance from the eye compared
// with the nearest surface's at its pixel, read back from a depth pass. Pure; only the
// read-back is in the renderer.
import type { NumberLabel } from "./picking.js";

/**
 * Per pixel, the distance from the eye of the nearest surface (clip w), Infinity where
 * there is none. Rows bottom to top, as `readPixels` gives them, `width × height`
 * device pixels.
 */
export type DepthMap = { readonly width: number; readonly height: number; readonly depth: Float32Array };

/** How much nearer than a label the surface must be to hide it: a share of the distance. */
const TOLERANCE = 0.01;

/**
 * The labels not hidden by the mesh. A label at CSS pixel (x, y) reads the depth map at
 * (x, y) × `scale` (the device pixel ratio) and its eight neighbours, and is shown when it
 * is no farther than the farthest of them (plus a small tolerance): a point on a
 * silhouette or a face's own centre stays, one behind a face goes.
 */
export function visibleLabels(labels: readonly NumberLabel[], map: DepthMap, scale: number): NumberLabel[] {
  const { width, height, depth } = map;
  return labels.filter((label) => {
    const px = Math.round(label.x * scale);
    const py = height - 1 - Math.round(label.y * scale);
    let farthest = -Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = px + dx;
        const y = py + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) {
          farthest = Infinity;
          continue;
        }
        farthest = Math.max(farthest, depth[y * width + x] as number);
      }
    }
    return label.depth <= farthest * (1 + TOLERANCE) + 1e-6;
  });
}
