// Run-time helpers of the random functions of the library (functions-random.ts):
// `rand` and `random`, hash-style randoms in 0 … 1 (1 excluded), built on the
// hash of runtime-noise.ts. Our own numbers, not Houdini's.
//
// - `rand(seed)` hashes the float32 bits of each seed component, so the smallest
//   change of the seed gives an unrelated number, as SideFX describes.
// - `random(position)` floors each component to the integer lattice first: the
//   value changes only from one whole number to the next.
//
// Every component of a vector result is a channel of its own, so the components
// are unrelated; the float result equals the first component.
// // houdini-check: Houdini's hash is not published; the numbers differ, the
// range and the character match.
import { finish, mix } from "./runtime-noise.js";

/** Salts that keep `rand` and `random` unrelated to each other and to the noises. */
const RAND_SALT = 0x2545f491;
const RANDOM_SALT = 0x6c8e9cf5;

const FLOAT_BITS = new Float32Array(1);
const INT_BITS = new Int32Array(FLOAT_BITS.buffer);

/** The float32 bits of `x`; 0 for -0 and for values that are not finite. */
function floatBits(x: number): number {
  if (!Number.isFinite(x)) return 0;
  FLOAT_BITS[0] = x;
  return FLOAT_BITS[0] === 0 ? 0 : (INT_BITS[0] as number);
}

/** `x` floored to a 32-bit integer; 0 for values that are not finite. */
function latticeBits(x: number): number {
  return Number.isFinite(x) ? Math.floor(x) | 0 : 0;
}

/** A hash as a number in 0 … 1, 1 excluded: 24 bits, so it stays below 1 as a float32 too. */
function unit(h: number): number {
  return (h >>> 8) / 16777216;
}

function hashed(keys: readonly number[], toBits: (x: number) => number, salt: number, channel: number): number {
  let h = salt;
  for (let i = 0; i < keys.length; i++) h = mix(h, toBits(keys[i] as number));
  return unit(finish(mix(h, channel)));
}

/** `rand` as a float: a number in 0 … 1 from the seed's components (1 to 4). */
export function rand(seed: readonly number[]): number {
  return hashed(seed, floatBits, RAND_SALT, 0);
}

/** `rand` as a vector of `size` unrelated components. */
export function vrand(seed: readonly number[], size: number): number[] {
  const out = new Array<number>(size);
  for (let c = 0; c < size; c++) out[c] = hashed(seed, floatBits, RAND_SALT, c);
  return out;
}

/** `random` as a float: a number in 0 … 1 from the lattice cell of `position` (1 to 4 components). */
export function random(position: readonly number[]): number {
  return hashed(position, latticeBits, RANDOM_SALT, 0);
}

/** `random` as a vector of `size` unrelated components. */
export function vrandom(position: readonly number[], size: number): number[] {
  const out = new Array<number>(size);
  for (let c = 0; c < size; c++) out[c] = hashed(position, latticeBits, RANDOM_SALT, c);
  return out;
}
