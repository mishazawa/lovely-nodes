// 4 × 4 transform matrices as VEX has them: row-major, row vectors (`p' = p * M`), so
// `a * b` applies `a` first. Plain 16-number arrays; the hot loop that applies one to
// points is in transformGeometry. Angles are degrees, as in Houdini's parms.

/** Row-major, 16 numbers; the translation is in the last row (12, 13, 14). */
export type Matrix4 = readonly number[];

export type Vector3 = readonly [number, number, number];

/** The order in which scale, rotate and translate apply, as Houdini's Transform Order menu. */
export type TransformOrder = "srt" | "str" | "rst" | "rts" | "tsr" | "trs";

/** The order in which the three axis rotations apply, as Houdini's Rotate Order menu. */
export type RotateOrder = "xyz" | "xzy" | "yxz" | "yzx" | "zxy" | "zyx";

export const TRANSFORM_ORDERS: readonly TransformOrder[] = ["srt", "str", "rst", "rts", "tsr", "trs"];
export const ROTATE_ORDERS: readonly RotateOrder[] = ["xyz", "xzy", "yxz", "yzx", "zxy", "zyx"];

export const IDENTITY: Matrix4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** `a * b`: apply `a`, then `b`. */
export function multiply(a: Matrix4, b: Matrix4): Matrix4 {
  const out = new Array<number>(16);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += (a[row * 4 + k] as number) * (b[k * 4 + col] as number);
      out[row * 4 + col] = sum;
    }
  }
  return out;
}

export function translation(t: Vector3): Matrix4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1];
}

export function scaling(s: Vector3): Matrix4 {
  return [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1];
}

/** A right-handed rotation of `degrees` about one axis (0 x, 1 y, 2 z). */
export function axisRotation(axis: 0 | 1 | 2, degrees: number): Matrix4 {
  const radians = (degrees * Math.PI) / 180;
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  // Row vectors: the transpose of the column-vector matrices.
  if (axis === 0) return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  if (axis === 1) return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Rotations about x, y and z by `degrees`, applied in `order`. */
export function eulerRotation(degrees: Vector3, order: RotateOrder): Matrix4 {
  let m = IDENTITY;
  for (const letter of order) {
    const axis = letter === "x" ? 0 : letter === "y" ? 1 : 2;
    m = multiply(m, axisRotation(axis, degrees[axis]));
  }
  return m;
}

export type TransformParts = {
  readonly translate: Vector3;
  readonly rotate: Vector3;
  readonly scale: Vector3;
  /** Rotation and scale happen about this point. */
  readonly pivot: Vector3;
  readonly transformOrder: TransformOrder;
  readonly rotateOrder: RotateOrder;
};

/** The matrix of Houdini's Transform parms: scale, rotate and translate in the given order, about the pivot. */
export function composeTransform(parts: TransformParts): Matrix4 {
  const pieces: Record<string, Matrix4> = {
    s: scaling(parts.scale),
    r: eulerRotation(parts.rotate, parts.rotateOrder),
    t: translation(parts.translate),
  };
  let m = translation([-parts.pivot[0], -parts.pivot[1], -parts.pivot[2]]);
  for (const letter of parts.transformOrder) m = multiply(m, pieces[letter] as Matrix4);
  return multiply(m, translation(parts.pivot));
}

/** The rotation of a unit quaternion `{x, y, z, w}` (VEX's vector4 order). A zero quaternion is the identity. */
export function quaternionRotation(x: number, y: number, z: number, w: number): Matrix4 {
  const length = Math.hypot(x, y, z, w);
  if (length === 0) return IDENTITY;
  const qx = x / length;
  const qy = y / length;
  const qz = z / length;
  const qw = w / length;
  return [
    1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qz * qw), 2 * (qx * qz - qy * qw), 0,
    2 * (qx * qy - qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qx * qw), 0,
    2 * (qx * qz + qy * qw), 2 * (qy * qz - qx * qw), 1 - 2 * (qx * qx + qy * qy), 0,
    0, 0, 0, 1,
  ];
}

/**
 * The rotation that takes +Z to `zAxis` and +Y as close to `up` as it can go, as
 * Houdini orients copies by `N` and `up`. A zero `zAxis` is the identity; an `up`
 * parallel to it falls back to another axis.
 */
export function frameRotation(zAxis: Vector3, up: Vector3): Matrix4 {
  const zLength = Math.hypot(zAxis[0], zAxis[1], zAxis[2]);
  if (zLength === 0) return IDENTITY;
  const z: Vector3 = [zAxis[0] / zLength, zAxis[1] / zLength, zAxis[2] / zLength];
  let x = cross(up, z);
  if (Math.hypot(x[0], x[1], x[2]) < 1e-9) x = cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z);
  const xLength = Math.hypot(x[0], x[1], x[2]);
  x = [x[0] / xLength, x[1] / xLength, x[2] / xLength];
  const y = cross(z, x);
  return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1];
}

function cross(a: Vector3, b: Vector3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * The 3 × 3 matrix (row-major, 9 numbers) that transforms normals: the inverse transpose
 * of the upper-left block. A singular matrix (a zero scale) gives zeros.
 */
export function normalMatrix(m: Matrix4): number[] {
  const a = m[0] as number, b = m[1] as number, c = m[2] as number;
  const d = m[4] as number, e = m[5] as number, f = m[6] as number;
  const g = m[8] as number, h = m[9] as number, i = m[10] as number;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (det === 0) return new Array<number>(9).fill(0);
  // Inverse transpose = cofactor matrix / det.
  return [
    (e * i - f * h) / det, -(d * i - f * g) / det, (d * h - e * g) / det,
    -(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det,
    (b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det,
  ];
}
