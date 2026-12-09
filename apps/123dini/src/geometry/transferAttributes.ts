// Attribute Transfer: point attributes of a source copied onto the nearest points of a
// destination. With a blend width, every source point up to that much farther than the
// nearest one also counts, weighted down linearly with the extra distance (floats only;
// ints and strings take the nearest). Destination points with no source point within
// the distance keep their value, or get the attribute's default.
import { createAttribute, type Attribute } from "./attribute.js";
import { attributeSize } from "./attributeType.js";
import { getAttribute, positions, type Geometry } from "./geometry.js";
import { globMatch } from "./glob.js";
import { nearestPointsInGrid, pointGrid } from "./pointGrid.js";
import { createStringInterner } from "./stringTable.js";
import { withAttribute } from "./withAttribute.js";

export type TransferOptions = {
  /** Which source point attributes: names and globs separated by spaces, `^` to exclude. P is never transferred. */
  readonly names: string;
  /** Source points farther than this are not used; Infinity for no limit. */
  readonly maxDistance: number;
  /** How much farther than the nearest a source point may be and still blend in; 0 takes the nearest only. */
  readonly blendWidth: number;
};

/** The names of `pattern` among `names`, in their order: globs, `^` removes. */
export function matchingNames(names: readonly string[], pattern: string): string[] {
  const chosen = new Set<string>();
  for (const token of pattern.split(/\s+/).filter((t) => t !== "")) {
    const remove = token.startsWith("^");
    const glob = remove ? token.slice(1) : token;
    for (const name of names) if (globMatch(glob, name)) (remove ? chosen.delete(name) : chosen.add(name));
  }
  return names.filter((name) => chosen.has(name));
}

/** Per destination point, the source points it takes from and their weights (summing to 1); empty where none is near enough. */
export function transferWeights(destination: Geometry, source: Geometry, maxDistance: number, blendWidth: number): { points: number[]; weights: number[] }[] {
  const grid = pointGrid(positions(source).values);
  const p = positions(destination).values;
  const out: { points: number[]; weights: number[] }[] = [];
  for (let point = 0; point < destination.points.count; point++) {
    const x = p[point * 3] as number, y = p[point * 3 + 1] as number, z = p[point * 3 + 2] as number;
    const nearest = nearestPointsInGrid(grid, { x, y, z, maxDistance, maxPoints: 1 });
    const first = nearest[0];
    if (first === undefined) {
      out.push({ points: [], weights: [] });
      continue;
    }
    if (!(blendWidth > 0)) {
      out.push({ points: [first], weights: [1] });
      continue;
    }
    const s = grid.positions;
    const distance = (q: number) => Math.hypot((s[q * 3] as number) - x, (s[q * 3 + 1] as number) - y, (s[q * 3 + 2] as number) - z);
    const d0 = distance(first);
    const near = nearestPointsInGrid(grid, { x, y, z, maxDistance: Math.min(maxDistance, d0 + blendWidth), maxPoints: Infinity });
    const weights = near.map((q) => Math.max(0, 1 - (distance(q) - d0) / blendWidth));
    const total = weights.reduce((a, b) => a + b, 0);
    out.push({ points: near, weights: weights.map((w) => w / total) });
  }
  return out;
}

/** `destination` with the chosen point attributes of `source` transferred onto its points. */
export function transferPointAttributes(destination: Geometry, source: Geometry, options: TransferOptions): Geometry {
  const names = matchingNames([...source.points.attributes.keys()], options.names).filter((name) => name !== "P");
  if (names.length === 0 || destination.points.count === 0) return destination;
  const weights = transferWeights(destination, source, options.maxDistance, options.blendWidth);
  let out = destination;
  for (const name of names) {
    const from = getAttribute(source, "point", name);
    if (from === undefined) continue;
    const existing = getAttribute(destination, "point", name);
    const base = existing !== undefined && existing.type === from.type ? existing : undefined;
    out = withAttribute(out, "point", name, transferred(from, base, weights, destination.points.count));
  }
  return out;
}

function transferred(from: Attribute, base: Attribute | undefined, weights: readonly { points: number[]; weights: number[] }[], count: number): Attribute {
  if (from.type === "string") {
    const start = base?.type === "string" ? base : createAttribute("string", count, from.default);
    const interner = createStringInterner(start.strings);
    const indices = Int32Array.from(start.indices);
    for (let row = 0; row < count; row++) {
      const q = weights[row]?.points[0];
      if (q !== undefined) indices[row] = interner.intern(from.strings[from.indices[q] as number] ?? "");
    }
    return { ...start, indices, strings: interner.strings() };
  }
  if (from.type === "int") {
    const start = base?.type === "int" ? base : createAttribute("int", count, from.default);
    const values = Int32Array.from(start.values);
    for (let row = 0; row < count; row++) {
      const q = weights[row]?.points[0];
      if (q !== undefined) values[row] = from.values[q] as number;
    }
    return { ...start, values };
  }
  const size = attributeSize(from.type);
  const start = base !== undefined && base.type !== "string" && base.type !== "int" && base.type === from.type ? base : createAttribute(from.type, count, from.default);
  const values = Float32Array.from(start.values);
  for (let row = 0; row < count; row++) {
    const entry = weights[row];
    if (entry === undefined || entry.points.length === 0) continue;
    for (let c = 0; c < size; c++) {
      let sum = 0;
      for (let k = 0; k < entry.points.length; k++) sum += (from.values[(entry.points[k] as number) * size + c] as number) * (entry.weights[k] as number);
      values[row * size + c] = sum;
    }
  }
  return { ...start, values };
}
