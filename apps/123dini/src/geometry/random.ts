// Deterministic random numbers for operations (Sort's Random, Scatter): a hash of a
// seed and an index, so the same parms always give the same geometry. Our own
// numbers, not Houdini's.

/** A 32-bit integer hash (lowbias32). */
function hash32(x: number): number {
  let h = x | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A number in 0 … 1 (1 excluded) for `index` under `seed`; `channel` gives unrelated streams. */
export function hashRandom(seed: number, index: number, channel = 0): number {
  const s = Math.round(seed * 1000) | 0;
  return hash32(hash32(hash32(s ^ 0x9e3779b9) + index) + channel * 0x632be5ab) / 4294967296;
}
