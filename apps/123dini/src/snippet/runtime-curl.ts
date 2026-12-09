// Run-time helpers of `curlnoise` and `curlxnoise` (functions-noise.ts): a
// divergence-free vector field, the cross product of the gradients of two
// unrelated noise fields (∇a × ∇b, whose divergence is zero), as the SideFX pages
// describe. `curlnoise` takes the gradient (Perlin-style) noise of
// runtime-noise.ts, `curlxnoise` the simplex noise of runtime-xnoise.ts. The
// gradients are central differences over x, y and z; a vector4's fourth
// component moves the fields over time and is not differentiated.
// // houdini-check: our own numbers and scale; SideFX gives no range.

import { noise } from "./runtime-noise.js";
import { xnoise } from "./runtime-xnoise.js";

/** Channels of the two potentials, away from those of `noise` and `xnoise` (0 … 2). */
const FIRST = 32;
const SECOND = 33;
/** The step of the central differences. */
const STEP = 1e-4;

type Field = (position: readonly number[], channel: number) => number;

function gradient(field: Field, position: readonly number[], channel: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const forward = position.slice();
    const backward = position.slice();
    forward[axis] = (forward[axis] as number) + STEP;
    backward[axis] = (backward[axis] as number) - STEP;
    out[axis] = (field(forward, channel) - field(backward, channel)) / (2 * STEP);
  }
  return out;
}

function curl(field: Field, position: readonly number[]): number[] {
  const p: number[] = [];
  for (let i = 0; i < Math.min(position.length, 4); i++) {
    const x = position[i] as number;
    p.push(Number.isFinite(x) ? x : 0);
  }
  while (p.length < 3) p.push(0);
  const [ax, ay, az] = gradient(field, p, FIRST);
  const [bx, by, bz] = gradient(field, p, SECOND);
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

/** `curlnoise` at a vector or vector4. */
export function curlnoise(position: readonly number[]): number[] {
  return curl(noise, position);
}

/** `curlxnoise` at a vector or vector4. */
export function curlxnoise(position: readonly number[]): number[] {
  return curl(xnoise, position);
}
