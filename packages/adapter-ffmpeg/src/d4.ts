import type { GraphNode } from "@lovely-nodes/core";

/**
 * One of the 8 D4 states as a 2×2 matrix `[[a, b], [c, d]]`, written `[a, b, c, d]`.
 * Pixel coordinates are measured from the frame centre, x right, y down; a filter moves
 * input pixel `p` to `M·p`. Settled in map ticket #59 (branch `research/d4-minimal-encoding`).
 */
export type D4 = readonly [number, number, number, number];

export const D4_IDENTITY: D4 = [1, 0, 0, 1];

/** `transpose` directions, by their symbolic ffmpeg names (`passthrough` never applies). */
export type TransposeDir = "cclock_flip" | "clock" | "cclock" | "clock_flip";

const HFLIP: D4 = [-1, 0, 0, 1];
const VFLIP: D4 = [1, 0, 0, -1];
const TRANSPOSE: Readonly<Record<TransposeDir, D4>> = {
  cclock_flip: [0, 1, 1, 0],
  clock: [0, -1, 1, 0],
  cclock: [0, 1, -1, 0],
  clock_flip: [0, -1, -1, 0],
};

export const HFLIP_TYPE = "ffmpeg::hflip::v1";
export const VFLIP_TYPE = "ffmpeg::vflip::v1";
export const TRANSPOSE_TYPE = "ffmpeg::transpose::v1";

export function isTransposeDir(value: unknown): value is TransposeDir {
  return typeof value === "string" && Object.hasOwn(TRANSPOSE, value);
}

/** `second · first`: the state of applying `first`, then `second`. */
export function multiplyD4(second: D4, first: D4): D4 {
  const [a, b, c, d] = second;
  const [e, f, g, h] = first;
  // `+ 0` turns -0 into 0, so equal states compare equal everywhere (`toEqual` included).
  return [a * e + b * g + 0, a * f + b * h + 0, c * e + d * g + 0, c * f + d * h + 0];
}

/**
 * The D4 state of one node: a bypassed node is the identity; an `hflip`, a `vflip` or a
 * `transpose` with a symbolic direction and no `passthrough` is its matrix. Anything
 * else has no state (it is a fusion barrier).
 */
export function d4Of(node: GraphNode): D4 | undefined {
  const known = node.type === HFLIP_TYPE || node.type === VFLIP_TYPE || node.type === TRANSPOSE_TYPE;
  if (!known) return undefined;
  if (node.flags.bypass === true) return D4_IDENTITY;
  if (node.type === HFLIP_TYPE) return HFLIP;
  if (node.type === VFLIP_TYPE) return VFLIP;
  const passthrough = node.parms["passthrough"];
  if (passthrough !== undefined && passthrough !== "none") return undefined;
  const dir = node.parms["dir"];
  return isTransposeDir(dir) ? TRANSPOSE[dir] : undefined;
}

/** The state of a chain of nodes applied in order, or undefined when one of them has none. */
export function foldD4(nodes: readonly GraphNode[]): D4 | undefined {
  let state = D4_IDENTITY;
  for (const node of nodes) {
    const next = d4Of(node);
    if (next === undefined) return undefined;
    state = multiplyD4(next, state);
  }
  return state;
}

const hflipNode = (): GraphNode => ({ type: HFLIP_TYPE, parms: {}, flags: {} });
const vflipNode = (): GraphNode => ({ type: VFLIP_TYPE, parms: {}, flags: {} });
const transposeNode = (dir: TransposeDir): GraphNode => ({ type: TRANSPOSE_TYPE, parms: { dir }, flags: {} });

function sameD4(x: D4, y: D4): boolean {
  return x[0] === y[0] && x[1] === y[1] && x[2] === y[2] && x[3] === y[3];
}

/**
 * The minimal filter chain for a state, the 8-row table of #59: identity → none,
 * `hflip`, `vflip`, rot180 → `hflip,vflip` (cheaper than two transposes), and each
 * w/h-swapping state → one `transpose`. Undefined for a matrix outside D4, which a
 * product of the filters' matrices never is.
 */
export function encodeD4(state: D4): GraphNode[] | undefined {
  if (sameD4(state, D4_IDENTITY)) return [];
  if (sameD4(state, HFLIP)) return [hflipNode()];
  if (sameD4(state, VFLIP)) return [vflipNode()];
  if (sameD4(state, multiplyD4(VFLIP, HFLIP))) return [hflipNode(), vflipNode()];
  for (const dir of Object.keys(TRANSPOSE)) {
    if (isTransposeDir(dir) && sameD4(state, TRANSPOSE[dir])) return [transposeNode(dir)];
  }
  return undefined;
}
