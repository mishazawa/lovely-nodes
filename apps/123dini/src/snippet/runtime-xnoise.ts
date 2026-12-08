// Run-time helper of `xnoise` (functions-noise.ts): simplex noise over 1 to 4
// dimensions, in 0 … 1 with its median at 0.5, as the SideFX page describes. The
// samples sit on a simplex lattice instead of a grid (fewer grid artifacts); each
// corner adds its hashed gradient with a quartic rolloff (0.5 - d²)⁴. Gradients
// come from the hash of runtime-noise.ts, one byte per component, made unit length.
// // houdini-check: our own numbers, not Houdini's; Houdini's higher-order
// B-spline is not reproduced, the range and character are.
//
// Pure from the outside. Inside, scratch arrays are reused between calls.

import { finish, mix } from "./runtime-noise.js";

const XNOISE_SALT = 0x5be0cd19;
/** Brings the sum of the corners to about ±0.5 per dimension count (measured); the rare sum beyond is clamped. */
const SCALE = [0, 34, 45, 50, 50];

const SKEWED_CELL = new Int32Array(4);
const OFFSET = new Float64Array(4);
const ORDER = new Int32Array(4);
const CORNER = new Int32Array(4);

/** Simplex noise at `position` (1 to 4 numbers), in 0 … 1. `channel` picks an unrelated field. */
export function xnoise(position: readonly number[], channel = 0): number {
  const n = Math.max(1, Math.min(position.length, 4));
  const skew = (Math.sqrt(n + 1) - 1) / n;
  const unskew = (1 - 1 / Math.sqrt(n + 1)) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += finite(position[i] ?? 0);
  const s = sum * skew;
  let cellSum = 0;
  for (let i = 0; i < n; i++) {
    const cell = Math.floor(finite(position[i] ?? 0) + s);
    SKEWED_CELL[i] = cell;
    cellSum += cell;
  }
  const t = cellSum * unskew;
  for (let i = 0; i < n; i++) {
    OFFSET[i] = finite(position[i] ?? 0) - ((SKEWED_CELL[i] as number) - t);
    ORDER[i] = i;
    CORNER[i] = 0;
  }
  // The simplex holding the point: walk the axes from the largest offset down.
  for (let i = 1; i < n; i++) {
    for (let j = i; j > 0 && (OFFSET[ORDER[j] as number] as number) > (OFFSET[ORDER[j - 1] as number] as number); j--) {
      const swap = ORDER[j] as number;
      ORDER[j] = ORDER[j - 1] as number;
      ORDER[j - 1] = swap;
    }
  }
  let total = 0;
  for (let corner = 0; corner <= n; corner++) {
    if (corner > 0) CORNER[ORDER[corner - 1] as number] = 1;
    let d2 = 0;
    let h = XNOISE_SALT + channel;
    for (let i = 0; i < n; i++) {
      const d = (OFFSET[i] as number) - (CORNER[i] as number) + corner * unskew;
      d2 += d * d;
      h = mix(h, ((SKEWED_CELL[i] as number) + (CORNER[i] as number)) | 0);
    }
    const falloff = 0.5 - d2;
    if (falloff <= 0) continue;
    h = finish(h);
    let dot = 0;
    let lengthSquared = 0;
    for (let i = 0; i < n; i++) {
      const g = ((h >>> (8 * i)) & 255) / 127.5 - 1;
      dot += g * ((OFFSET[i] as number) - (CORNER[i] as number) + corner * unskew);
      lengthSquared += g * g;
    }
    if (n > 1 && lengthSquared > 0) dot /= Math.sqrt(lengthSquared);
    const f2 = falloff * falloff;
    total += f2 * f2 * dot;
  }
  return Math.max(0, Math.min(1, 0.5 + total * (SCALE[n] as number)));
}

/** Vector simplex noise: three unrelated channels of `xnoise`. */
export function vxnoise(position: readonly number[]): number[] {
  return [xnoise(position, 0), xnoise(position, 1), xnoise(position, 2)];
}

function finite(x: number): number {
  return Number.isFinite(x) ? x : 0;
}
