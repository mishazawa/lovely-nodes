// Edge patterns (ADR 0015): which of the geometry's edges a pattern selects. Tokens
// separated by spaces, applied left to right as with element patterns:
// - `p3-7`: the edge between points 3 and 7; `p0-1-2-3`: the edges along that path;
// - `*` alone: every edge;
// - a name or glob over edge group names: the group's pairs that are edges;
// - `^token` removes what the token would add; a pattern starting with `^` starts
//   from every edge; an empty pattern is every edge.
// Pairs that are not edges of the geometry are not selected.
// houdini-check: primitive edges (`0e1`) and point groups as `p` ranges are not supported.
import { edgeLookup, geometryEdges } from "./edges.js";
import type { Geometry } from "./geometry.js";
import { globMatch } from "./glob.js";

const PATH = /^p(\d+(?:-\d+)+)$/;

/** One byte per edge of `geometryEdges(geometry)`, 1 for those the pattern selects. */
export function edgePatternMask(geometry: Geometry, pattern: string): Uint8Array {
  const edges = geometryEdges(geometry);
  const count = edges.length / 2;
  const lookup = edgeLookup(edges);
  const mask = new Uint8Array(count);
  const tokens = pattern.split(/\s+/).filter((token) => token !== "");
  if (tokens.length === 0 || (tokens[0] as string).startsWith("^")) mask.fill(1);
  for (const token of tokens) {
    const remove = token.startsWith("^");
    const body = remove ? token.slice(1) : token;
    const value = remove ? 0 : 1;
    const set = (a: number, b: number) => {
      const e = lookup(a, b);
      if (e >= 0) mask[e] = value;
    };
    const path = PATH.exec(body);
    if (path !== null) {
      const points = (path[1] as string).split("-").map(Number);
      for (let i = 0; i + 1 < points.length; i++) set(points[i] as number, points[i + 1] as number);
      continue;
    }
    if (body === "*") {
      mask.fill(value);
      continue;
    }
    for (const [name, pairs] of geometry.edgeGroups) {
      if (!globMatch(body, name)) continue;
      for (let i = 0; i + 1 < pairs.length; i += 2) set(pairs[i] as number, pairs[i + 1] as number);
    }
  }
  return mask;
}
