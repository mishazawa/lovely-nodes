// Shared by the round generators (Sphere, Tube, Circle, Torus): a small builder of
// points and polygons in a local frame, turned to the chosen orientation and moved
// to the centre at the end. Turning is a cyclic swap of axes, so windings (and so
// facings) survive it.
import { polygonGeometry, type Geometry } from "../geometry/index.js";
import type { ParmDeclaration } from "./declaration.js";

export type ShapeBuilder = {
  /** `xyz` per point, in the local frame. */
  readonly points: number[];
  /** Point indices per polygon, in winding order. */
  readonly polygons: number[][];
  /** Indices into `polygons` of the open polylines. */
  readonly open: number[];
};

export function shapeBuilder(): ShapeBuilder {
  return { points: [], polygons: [], open: [] };
}

/** Adds a point and gives its index. */
export function addPoint(shape: ShapeBuilder, x: number, y: number, z: number): number {
  shape.points.push(x, y, z);
  return shape.points.length / 3 - 1;
}

/**
 * How many cyclic steps turn the local frame: 0 keeps it, 1 sends local x, y, z to
 * world y, z, x, 2 sends them to world z, x, y.
 */
export type AxisTurn = 0 | 1 | 2;

/** Orientation of a shape built with its axis along local Y: which world axis that becomes. */
export const axisOrientParm: ParmDeclaration = {
  name: "orient",
  label: "Orientation",
  kind: "menu",
  default: "y",
  menu: [
    { token: "x", label: "X Axis" },
    { token: "y", label: "Y Axis" },
    { token: "z", label: "Z Axis" },
  ],
  help: "The axis the shape is built around.",
};

/** The turn that sends local Y to the world axis `token`. */
export function turnForAxis(token: string): AxisTurn {
  if (token === "x") return 2;
  if (token === "z") return 1;
  return 0;
}

/** Orientation of a flat shape built in the local XY plane facing +Z: which plane it lies in. */
export const planeOrientParm: ParmDeclaration = {
  name: "orient",
  label: "Orientation",
  kind: "menu",
  default: "xy",
  menu: [
    { token: "xy", label: "XY Plane" },
    { token: "yz", label: "YZ Plane" },
    { token: "zx", label: "ZX Plane" },
  ],
  help: "The plane the shape lies in. It faces +Z, +X or +Y.",
};

/** The turn that sends the local XY plane (facing +Z) to the plane `token`. */
export function turnForPlane(token: string): AxisTurn {
  if (token === "yz") return 1;
  if (token === "zx") return 2;
  return 0;
}

/** The finished geometry: local points turned by `turn`, scaled along the world axes by `scale`, and moved by `center`. */
export function shapeGeometry(
  shape: ShapeBuilder,
  turn: AxisTurn,
  center: readonly [number, number, number],
  scale: readonly [number, number, number] = [1, 1, 1],
): Geometry {
  const count = shape.points.length / 3;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = shape.points[i * 3] as number;
    const y = shape.points[i * 3 + 1] as number;
    const z = shape.points[i * 3 + 2] as number;
    const [wx, wy, wz] = turn === 0 ? [x, y, z] : turn === 1 ? [z, x, y] : [y, z, x];
    positions[i * 3] = wx * scale[0] + center[0];
    positions[i * 3 + 1] = wy * scale[1] + center[1];
    positions[i * 3 + 2] = wz * scale[2] + center[2];
  }
  let vertexCount = 0;
  for (const polygon of shape.polygons) vertexCount += polygon.length;
  const vertexPoint = new Int32Array(vertexCount);
  const primStart = new Int32Array(shape.polygons.length + 1);
  let v = 0;
  shape.polygons.forEach((polygon, prim) => {
    for (const point of polygon) vertexPoint[v++] = point;
    primStart[prim + 1] = v;
  });
  const primClosed = new Uint8Array(shape.polygons.length).fill(1);
  for (const prim of shape.open) primClosed[prim] = 0;
  return polygonGeometry(positions, vertexPoint, primStart, primClosed);
}

/** An int parm read as a whole number of at least `min`, at most `max`. */
export function countParm(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(Number.isFinite(value) ? value : min)));
}
