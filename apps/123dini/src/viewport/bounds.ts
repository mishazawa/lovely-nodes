// The axis-aligned bounding box of a geometry's points: what the camera frames.
import { positions, type Geometry } from "../geometry/index.js";

export type Bounds = {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
};

/** The bounds of every point, or undefined for a geometry with no points (or only non-finite ones). */
export function geometryBounds(geometry: Geometry): Bounds | undefined {
  const p = positions(geometry).values;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (let i = 0; i < geometry.points.count; i++) {
    const x = p[i * 3] as number;
    const y = p[i * 3 + 1] as number;
    const z = p[i * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    any = true;
    if (x < (min[0] as number)) min[0] = x;
    if (y < (min[1] as number)) min[1] = y;
    if (z < (min[2] as number)) min[2] = z;
    if (x > (max[0] as number)) max[0] = x;
    if (y > (max[1] as number)) max[1] = y;
    if (z > (max[2] as number)) max[2] = z;
  }
  if (!any) return undefined;
  return { min: [min[0] as number, min[1] as number, min[2] as number], max: [max[0] as number, max[1] as number, max[2] as number] };
}
