// Scattering points over polygons: each point lands on a triangle picked with
// probability by area, at a uniform place inside it. Seeded, so the same parms give
// the same points; Houdini's own numbers differ.
import { createAttribute } from "./attribute.js";
import { positions, type Geometry } from "./geometry.js";
import { polygonGeometry } from "./polygonGeometry.js";
import { hashRandom } from "./random.js";
import { triangulate } from "./triangulate.js";
import { withAttribute } from "./withAttribute.js";

export type ScatterOptions = {
  readonly count: number;
  readonly seed: number;
  /** The primitives to scatter on (1 = yes); every one when undefined. */
  readonly primitives?: Uint8Array;
  /** Add `sourceprim`, the primitive each point lies on. */
  readonly sourcePrim: boolean;
};

/** `count` points on the closed polygons of `geometry`, nothing else. */
export function scatterPoints(geometry: Geometry, options: ScatterOptions): Geometry {
  const p = positions(geometry).values;
  const { vertices, primitives } = triangulate(geometry);
  const triangles: number[] = [];
  const cumulative: number[] = [];
  let total = 0;
  for (let t = 0; t < primitives.length; t++) {
    if (options.primitives !== undefined && options.primitives[primitives[t] as number] !== 1) continue;
    const [a, b, c] = [0, 1, 2].map((k) => (geometry.vertexPoint[vertices[t * 3 + k] as number] as number) * 3) as [number, number, number];
    const ux = (p[b] as number) - (p[a] as number), uy = (p[b + 1] as number) - (p[a + 1] as number), uz = (p[b + 2] as number) - (p[a + 2] as number);
    const vx = (p[c] as number) - (p[a] as number), vy = (p[c + 1] as number) - (p[a + 1] as number), vz = (p[c + 2] as number) - (p[a + 2] as number);
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    if (!(area > 0)) continue;
    total += area;
    triangles.push(t);
    cumulative.push(total);
  }
  const count = triangles.length === 0 ? 0 : Math.max(0, Math.floor(options.count));
  const out = new Float32Array(count * 3);
  const sources = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const target = hashRandom(options.seed, i, 0) * total;
    let lo = 0, hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((cumulative[mid] as number) > target) hi = mid;
      else lo = mid + 1;
    }
    const t = triangles[lo] as number;
    // Uniform in the triangle: fold the unit square's upper half back.
    let u = hashRandom(options.seed, i, 1);
    let v = hashRandom(options.seed, i, 2);
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const [a, b, c] = [0, 1, 2].map((k) => (geometry.vertexPoint[vertices[t * 3 + k] as number] as number) * 3) as [number, number, number];
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (p[a + k] as number) + ((p[b + k] as number) - (p[a + k] as number)) * u + ((p[c + k] as number) - (p[a + k] as number)) * v;
    sources[i] = primitives[t] as number;
  }
  const scattered = polygonGeometry(out, new Int32Array(0), new Int32Array(1));
  if (!options.sourcePrim) return scattered;
  const attribute = createAttribute("int", count, -1);
  attribute.values.set(sources);
  return withAttribute(scattered, "point", "sourceprim", attribute);
}
