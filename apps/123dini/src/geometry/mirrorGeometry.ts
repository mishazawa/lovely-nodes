// Mirroring: a reflected copy of the geometry (or of some of its primitives) across a
// plane, its windings reversed so it faces out like the original, `N` reflected with
// it. The original stays first, the copy follows; points of the two that meet on the
// plane can be fused into one.
import { positions, type Geometry } from "./geometry.js";
import { fusePoints } from "./fusePoints.js";
import { mergeGeometries } from "./mergeGeometries.js";
import { removeElements } from "./removeElements.js";
import { reversePrimitives } from "./reversePrimitives.js";
import { transformGeometry } from "./transformGeometry.js";
import type { Matrix4, Vector3 } from "./transformMatrix.js";
import { withGroup } from "./withAttribute.js";

export type MirrorOptions = {
  /** A point on the plane. */
  readonly origin: Vector3;
  /** The plane's normal; its length does not count. */
  readonly direction: Vector3;
  /** How far the plane is moved from the origin along the direction. */
  readonly distance: number;
  /** One byte per primitive, non-zero for the ones mirrored; absent: all. */
  readonly primitives?: Uint8Array;
  /** Keep the input before the copy; off: only the copy. */
  readonly keepOriginal: boolean;
  /** Fuse original and copy points this close to each other and to the plane; absent: no fusing. */
  readonly consolidateTolerance?: number;
  /** A primitive group of the copy's primitives; empty: none. */
  readonly outputGroup: string;
};

/** The reflection across the plane through `centre` with unit normal `n`, as a row-vector matrix. */
export function reflectionMatrix(centre: Vector3, n: Vector3): Matrix4 {
  const [nx, ny, nz] = n;
  const k = 2 * (centre[0] * nx + centre[1] * ny + centre[2] * nz);
  return [
    1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * nz, 0,
    -2 * ny * nx, 1 - 2 * ny * ny, -2 * ny * nz, 0,
    -2 * nz * nx, -2 * nz * ny, 1 - 2 * nz * nz, 0,
    k * nx, k * ny, k * nz, 1,
  ];
}

/**
 * The geometry with a mirrored copy of its chosen primitives (and the points they
 * use; with no choice, every point). A zero direction mirrors nothing: the input
 * comes back, or nothing new with Keep Original off.
 */
export function mirrorGeometry(geometry: Geometry, options: MirrorOptions): Geometry {
  const [dx, dy, dz] = options.direction;
  const length = Math.hypot(dx, dy, dz);
  if (length === 0) return geometry;
  const n: Vector3 = [dx / length, dy / length, dz / length];
  const centre: Vector3 = [
    options.origin[0] + n[0] * options.distance,
    options.origin[1] + n[1] * options.distance,
    options.origin[2] + n[2] * options.distance,
  ];

  const part = options.primitives === undefined ? geometry : chosenPart(geometry, options.primitives);
  let copy = reversePrimitives(transformGeometry(part, reflectionMatrix(centre, n)));
  const name = options.outputGroup.trim();
  if (name !== "") copy = withGroup(copy, "primitive", name, new Uint8Array(copy.primitives.count).fill(1));
  if (!options.keepOriginal) return copy;

  let result = mergeGeometries([geometry, copy]).geometry;
  const tolerance = options.consolidateTolerance;
  if (tolerance !== undefined && tolerance >= 0) {
    // Only points on the plane fuse, so nothing else of the original is touched.
    const p = positions(result).values;
    const seam = new Uint8Array(result.points.count);
    for (let point = 0; point < seam.length; point++) {
      const side =
        ((p[point * 3] as number) - centre[0]) * n[0] +
        ((p[point * 3 + 1] as number) - centre[1]) * n[1] +
        ((p[point * 3 + 2] as number) - centre[2]) * n[2];
      if (Math.abs(side) <= tolerance) seam[point] = 1;
    }
    result = fusePoints(result, { distance: tolerance, points: seam, removeDegenerate: false }).geometry;
  }
  return result;
}

/** Only the chosen primitives and the points they use. */
function chosenPart(geometry: Geometry, chosen: Uint8Array): Geometry {
  const { vertexPoint, primStart } = geometry;
  const primitives = new Uint8Array(geometry.primitives.count);
  const points = new Uint8Array(geometry.points.count).fill(1);
  for (let prim = 0; prim < primitives.length; prim++) {
    if (chosen[prim] === 0) {
      primitives[prim] = 1;
      continue;
    }
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) points[vertexPoint[v] as number] = 0;
  }
  return removeElements(geometry, { primitives, points });
}
