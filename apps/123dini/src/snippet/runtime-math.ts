// Run-time helpers of the math functions of the library (functions-math.ts).
// Pure; scalars are JS numbers, vectors small arrays, as everywhere in the runtime.

/**
 * `fit`: `value` taken from the range omin … omax to the range nmin … nmax, and
 * kept inside the new range when it is outside the old one. An old range of zero
 * width gives the middle of the new one.
 * // houdini-check: the zero-width range.
 */
export function fit(value: number, omin: number, omax: number, nmin: number, nmax: number): number {
  const width = omax - omin;
  if (width === 0) return (nmin + nmax) * 0.5;
  const t = (value - omin) / width;
  if (t <= 0) return nmin;
  if (t >= 1) return nmax;
  return nmin + (nmax - nmin) * t;
}

/** `fit` of vectors: each component on its own. */
export function fitv(
  value: readonly number[],
  omin: readonly number[],
  omax: readonly number[],
  nmin: readonly number[],
  nmax: readonly number[],
): number[] {
  const out = new Array<number>(value.length);
  for (let i = 0; i < value.length; i++) {
    out[i] = fit(value[i] as number, omin[i] as number, omax[i] as number, nmin[i] as number, nmax[i] as number);
  }
  return out;
}
