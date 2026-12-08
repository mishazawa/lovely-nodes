// Run-time helpers of the noise functions of the library (functions-noise.ts).
//
// `noise` is gradient (Perlin-style) noise over 1 to 4 dimensions: a lattice of
// pseudo-random gradients, blended with the quintic fade, so it is smooth, the
// same for the same position on every run and machine, and 0.5 at every lattice
// point. Results stay inside 0 … 1 and centre on 0.5, as Houdini's `noise` does.
// // houdini-check: Houdini's own lattice and gradients are not published, so the
// numbers differ from Houdini's; the character (range, smoothness, feature size
// of one unit) is what matches.
//
// Pure from the outside. Inside, three scratch arrays are reused between calls to
// keep a call free of allocations.

const CELL = new Int32Array(4);
const FRACTION = new Float64Array(4);
const FADE = new Float64Array(4);

/** One step of a 32-bit hash (murmur3's mixing): `h` with `k` mixed in. Shared by the random and noise helpers. */
export function mix(h: number, k: number): number {
  k = Math.imul(k, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  k = Math.imul(k, 0x1b873593);
  h ^= k;
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}

/** The last step of the hash: spreads every input bit over the result. */
export function finish(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/**
 * Gradient noise at `position` (1 to 4 numbers), in 0 … 1. `channel` picks an
 * unrelated noise field: vector noise is three channels. `periods` (whole cells
 * per axis; 0 or less, or missing, for none) makes the field repeat (`pnoise`).
 */
export function noise(position: readonly number[], channel = 0, periods?: readonly number[]): number {
  const n = Math.min(position.length, 4);
  for (let i = 0; i < n; i++) {
    const raw = position[i] as number;
    const x = Number.isFinite(raw) ? raw : 0;
    const cell = Math.floor(x);
    const f = x - cell;
    CELL[i] = cell;
    FRACTION[i] = f;
    FADE[i] = f * f * f * (f * (f * 6 - 15) + 10);
  }
  let total = 0;
  const corners = 1 << n;
  for (let corner = 0; corner < corners; corner++) {
    let h = channel | 0;
    let weight = 1;
    for (let i = 0; i < n; i++) {
      const bit = (corner >> i) & 1;
      h = mix(h, wrapCell(((CELL[i] as number) + bit) | 0, periods?.[i] ?? 0));
      weight *= bit === 1 ? (FADE[i] as number) : 1 - (FADE[i] as number);
    }
    if (weight === 0) continue;
    h = finish(h);
    // The corner's gradient: one byte of the hash per component, each in -1 … 1.
    let dot = 0;
    let lengthSquared = 0;
    for (let i = 0; i < n; i++) {
      const g = ((h >>> (8 * i)) & 255) / 127.5 - 1;
      dot += g * ((FRACTION[i] as number) - ((corner >> i) & 1));
      lengthSquared += g * g;
    }
    // In one dimension the gradient's size is the variety; in more it is its direction.
    if (n > 1 && lengthSquared > 0) dot /= Math.sqrt(lengthSquared);
    total += weight * dot;
  }
  // With unit gradients the sum stays within ±sqrt(n)/2 (±1/2 in one dimension).
  return n > 1 ? 0.5 + total / Math.sqrt(n) : 0.5 + total;
}

/** A lattice cell number taken modulo `period` (a whole number of cells); unchanged for a period below 1. */
export function wrapCell(cell: number, period: number): number {
  const p = Math.floor(period);
  if (!(p >= 1) || p > 0x7fffffff) return cell;
  const r = cell % p;
  return r < 0 ? r + p : r;
}

/** Vector noise: three unrelated channels of `noise`. */
export function vnoise(position: readonly number[]): number[] {
  return [noise(position, 0), noise(position, 1), noise(position, 2)];
}

/** `pnoise`: `noise` repeating every `periods` cells per axis (0 for none); equal to `noise` without periods. */
export function pnoise(position: readonly number[], periods: readonly number[]): number {
  return noise(position, 0, periods);
}

/** Vector `pnoise`: three unrelated channels. */
export function vpnoise(position: readonly number[], periods: readonly number[]): number[] {
  return [noise(position, 0, periods), noise(position, 1, periods), noise(position, 2, periods)];
}
