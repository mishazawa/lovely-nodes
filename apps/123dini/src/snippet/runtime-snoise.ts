// Run-time helpers of the three-dimensional noises with turbulence
// (functions-noise.ts): `onoise` (Perlin, about -1 … 1) and `snoise` (sparse
// convolution, about -1.7 … 1.7), both with optional periods and turbulence. Built
// on the hash and the gradient noise of runtime-noise.ts. Our own numbers, not
// Houdini's: the ranges and character follow the SideFX pages.

import { finish, mix, noise, wrapCell } from "./runtime-noise.js";

/** How far `onoise` and `snoise` reach either side of zero. */
export const ONOISE_BOUND = 1;
export const SNOISE_BOUND = 1.7;

/** Channels of the gradient noise used by `onoise`, away from those of `noise` (0 … 2). */
const ONOISE_CHANNEL = 16;
const SPARSE_SALT = 0x3c6ef372;
/** Impulses per lattice cell of the sparse convolution. */
const IMPULSES = 3;
/** Brings the sum of the impulses to about ±1.7; the rare sum beyond is clamped. */
const SPARSE_SCALE = 1.05;
/** Stretches the gradient noise (about ±0.6 in three dimensions) to about ±1; the rare value beyond is clamped. */
const ONOISE_GAIN = 1.65;
const MAX_OCTAVES = 16;

/** A signed noise of three dimensions: position, channel, periods. */
type Field = (position: readonly number[], channel: number, periods: readonly number[]) => number;

const finite = (x: number): number => (Number.isFinite(x) ? x : 0);

/** One octave of `onoise`: the gradient noise moved to -1 … 1. */
function perlinField(position: readonly number[], channel: number, periods: readonly number[]): number {
  const value = (2 * noise(position, ONOISE_CHANNEL + channel, periods) - 1) * ONOISE_GAIN;
  return Math.max(-ONOISE_BOUND, Math.min(ONOISE_BOUND, value));
}

/**
 * One octave of `snoise`: sparse convolution noise. Each lattice cell holds a few
 * impulses at hashed places with hashed weights in -1 … 1; a point sums the
 * impulses within one unit, each weighted by a meta-ball rolloff (1 - d²)³.
 */
function sparseField(position: readonly number[], channel: number, periods: readonly number[]): number {
  const x = finite(position[0] ?? 0);
  const y = finite(position[1] ?? 0);
  const z = finite(position[2] ?? 0);
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const cz = Math.floor(z);
  let total = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx;
        const iy = cy + dy;
        const iz = cz + dz;
        let cell = mix(SPARSE_SALT + channel, wrapCell(ix | 0, periods[0] ?? 0));
        cell = mix(cell, wrapCell(iy | 0, periods[1] ?? 0));
        cell = mix(cell, wrapCell(iz | 0, periods[2] ?? 0));
        for (let k = 0; k < IMPULSES; k++) {
          const h = finish(mix(cell, k));
          const px = ix + ((h & 255) + 0.5) / 256 - x;
          const py = iy + (((h >>> 8) & 255) + 0.5) / 256 - y;
          const pz = iz + (((h >>> 16) & 255) + 0.5) / 256 - z;
          const d2 = px * px + py * py + pz * pz;
          if (d2 >= 1) continue;
          const t = 1 - d2;
          total += (((h >>> 24) & 255) / 127.5 - 1) * t * t * t;
        }
      }
    }
  }
  return Math.max(-SNOISE_BOUND, Math.min(SNOISE_BOUND, total * SPARSE_SCALE));
}

/**
 * `turbulence` octaves of `field`, each at twice the frequency (and periods) of
 * the one before and `rough` times its amplitude, averaged by their amplitudes so
 * the result keeps the field's range; then `atten` bends it: the result's size,
 * relative to `bound`, is raised to that power.
 * // houdini-check: SideFX does not describe turbulence, rough and atten exactly.
 */
function turbulent(
  field: Field,
  bound: number,
  position: readonly number[],
  channel: number,
  periods: readonly number[],
  turbulence: number,
  rough: number,
  atten: number,
): number {
  const octaves = Math.max(1, Math.min(MAX_OCTAVES, Math.trunc(finite(turbulence))));
  const roughness = Math.abs(finite(rough));
  let sum = 0;
  let weights = 0;
  let amplitude = 1;
  let frequency = 1;
  for (let octave = 0; octave < octaves && amplitude > 0; octave++) {
    const scaled = [finite(position[0] ?? 0) * frequency, finite(position[1] ?? 0) * frequency, finite(position[2] ?? 0) * frequency];
    const scaledPeriods = periods.map((p) => p * frequency);
    sum += amplitude * field(scaled, channel, scaledPeriods);
    weights += amplitude;
    amplitude *= roughness;
    frequency *= 2;
  }
  const value = sum / weights;
  const power = Number.isFinite(atten) && atten > 0 ? atten : 1;
  if (power === 1) return value;
  const size = Math.min(1, Math.abs(value) / bound);
  return Math.sign(value) * bound * Math.pow(size, power);
}

/** `onoise` as a float: Perlin noise in about -1 … 1 at a vector, with periods and turbulence. */
export function onoise(
  position: readonly number[],
  periods: readonly number[] = [],
  turbulence = 1,
  rough = 0.5,
  atten = 1,
  channel = 0,
): number {
  return turbulent(perlinField, ONOISE_BOUND, position, channel, periods, turbulence, rough, atten);
}

/** `onoise` as a vector: three unrelated channels. */
export function vonoise(position: readonly number[], periods: readonly number[] = [], turbulence = 1, rough = 0.5, atten = 1): number[] {
  return [0, 1, 2].map((c) => onoise(position, periods, turbulence, rough, atten, c));
}

/** `snoise` as a float: sparse convolution noise in about -1.7 … 1.7 at a vector, with periods and turbulence. */
export function snoise(
  position: readonly number[],
  periods: readonly number[] = [],
  turbulence = 1,
  rough = 0.5,
  atten = 1,
  channel = 0,
): number {
  return turbulent(sparseField, SNOISE_BOUND, position, channel, periods, turbulence, rough, atten);
}

/** `snoise` as a vector: three unrelated channels. */
export function vsnoise(position: readonly number[], periods: readonly number[] = [], turbulence = 1, rough = 0.5, atten = 1): number[] {
  return [0, 1, 2].map((c) => snoise(position, periods, turbulence, rough, atten, c));
}
