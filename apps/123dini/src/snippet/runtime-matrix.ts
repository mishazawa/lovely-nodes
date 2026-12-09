// Run-time helpers of the matrix and rotation functions (functions-matrix.ts).
// Pure. Matrices are flat row-major arrays (n×n), row vectors as in Houdini:
// v' = v * M, so in A * B the transform A applies first. A rotation by a
// positive angle turns counterclockwise looking down its axis (right hand).
// Quaternions are vector4 {x, y, z, w}, w the real part.
//
// Orders are the integers of Houdini's math.h (preprocess-macros.ts):
// XFORM_SRT … XFORM_TRS (0 … 5) and XFORM_XYZ … XFORM_ZYX (0 … 5); a value out
// of range is clamped. In XFORM_XYZ the rotation about X applies first.

type Vec = readonly number[];

const TRS_ORDERS = ["SRT", "STR", "RST", "RTS", "TSR", "TRS"] as const;
const XYZ_ORDERS: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
const DEGREES = 180 / Math.PI;
const RADIANS = Math.PI / 180;
const ZERO3 = [0, 0, 0] as const;
const IDENTITY_Q = [0, 0, 0, 1] as const;

function clampOrder(order: number): number {
  const i = Math.trunc(order);
  if (!(i > 0)) return 0;
  return i > 5 ? 5 : i;
}

function rotationOrder(xyz: number): readonly [number, number, number] {
  return XYZ_ORDERS[clampOrder(xyz)] ?? [0, 1, 2];
}

const at = (a: Vec, i: number): number => a[i] as number;

// ── Small vector3 helpers (private to this family) ─────────────────────────

function dot3(a: Vec, b: Vec): number {
  return at(a, 0) * at(b, 0) + at(a, 1) * at(b, 1) + at(a, 2) * at(b, 2);
}

function cross3(a: Vec, b: Vec): number[] {
  return [
    at(a, 1) * at(b, 2) - at(a, 2) * at(b, 1),
    at(a, 2) * at(b, 0) - at(a, 0) * at(b, 2),
    at(a, 0) * at(b, 1) - at(a, 1) * at(b, 0),
  ];
}

function length3(a: Vec): number {
  return Math.sqrt(dot3(a, a));
}

/** `a` scaled to length 1; the zero vector stays zero. */
function normalize3(a: Vec): number[] {
  const len = length3(a);
  return len === 0 ? [0, 0, 0] : [at(a, 0) / len, at(a, 1) / len, at(a, 2) / len];
}

function scale3(a: Vec, s: number): number[] {
  return [at(a, 0) * s, at(a, 1) * s, at(a, 2) * s];
}

function sub3(a: Vec, b: Vec): number[] {
  return [at(a, 0) - at(b, 0), at(a, 1) - at(b, 1), at(a, 2) - at(b, 2)];
}

// ── General n×n ─────────────────────────────────────────────────────────────

function identity(n: number): number[] {
  const out = new Array<number>(n * n).fill(0);
  for (let i = 0; i < n; i++) out[i * n + i] = 1;
  return out;
}

function multiply(a: Vec, b: Vec, n: number): number[] {
  const out = new Array<number>(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < n; k++) sum += at(a, i * n + k) * at(b, k * n + j);
      out[i * n + j] = sum;
    }
  }
  return out;
}

function swapRows(a: number[], r1: number, r2: number, n: number): void {
  for (let k = 0; k < n; k++) {
    const t = at(a, r1 * n + k);
    a[r1 * n + k] = at(a, r2 * n + k);
    a[r2 * n + k] = t;
  }
}

/** The row at or below `col` with the largest value in column `col`. */
function pivotRow(a: Vec, col: number, n: number): number {
  let pivot = col;
  for (let row = col + 1; row < n; row++) {
    if (Math.abs(at(a, row * n + col)) > Math.abs(at(a, pivot * n + col))) pivot = row;
  }
  return pivot;
}

/** `transpose(m)`. */
export function mtranspose(m: Vec, n: number): number[] {
  const out = new Array<number>(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[j * n + i] = at(m, i * n + j);
  return out;
}

/** `determinant(m)`, by elimination with partial pivoting. */
export function mdeterminant(m: Vec, n: number): number {
  const a = m.slice(0, n * n);
  let det = 1;
  for (let col = 0; col < n; col++) {
    const pivot = pivotRow(a, col, n);
    const p = at(a, pivot * n + col);
    if (p === 0) return 0;
    if (pivot !== col) {
      swapRows(a, pivot, col, n);
      det = -det;
    }
    det *= p;
    for (let row = col + 1; row < n; row++) {
      const f = at(a, row * n + col) / p;
      for (let k = col; k < n; k++) a[row * n + k] = at(a, row * n + k) - f * at(a, col * n + k);
    }
  }
  return det;
}

/** Pivots smaller than this make a matrix singular for `invert`. */
const SINGULAR = 1e-12;

/**
 * `invert(m)` by Gauss-Jordan elimination. Houdini leaves the result for a
 * singular matrix undefined; we give the matrix back unchanged.
 * // houdini-check: the singular case.
 */
export function minvert(m: Vec, n: number): number[] {
  const a = m.slice(0, n * n);
  const inv = identity(n);
  for (let col = 0; col < n; col++) {
    const pivot = pivotRow(a, col, n);
    const p = at(a, pivot * n + col);
    if (!(Math.abs(p) > SINGULAR)) return m.slice();
    swapRows(a, pivot, col, n);
    swapRows(inv, pivot, col, n);
    for (let k = 0; k < n; k++) {
      a[col * n + k] = at(a, col * n + k) / p;
      inv[col * n + k] = at(inv, col * n + k) / p;
    }
    for (let row = 0; row < n; row++) {
      const f = at(a, row * n + col);
      if (row === col || f === 0) continue;
      for (let k = 0; k < n; k++) {
        a[row * n + k] = at(a, row * n + k) - f * at(a, col * n + k);
        inv[row * n + k] = at(inv, row * n + k) - f * at(inv, col * n + k);
      }
    }
  }
  return inv;
}

// ── 3×3 and 4×4 building blocks ─────────────────────────────────────────────

/** A 4×4 matrix with linear part `m3` and translation `t`. */
function affine(m3: Vec, t: Vec): number[] {
  return [
    at(m3, 0), at(m3, 1), at(m3, 2), 0,
    at(m3, 3), at(m3, 4), at(m3, 5), 0,
    at(m3, 6), at(m3, 7), at(m3, 8), 0,
    at(t, 0), at(t, 1), at(t, 2), 1,
  ];
}

/** The upper-left 3×3 block of a 4×4 matrix. */
function linear(m4: Vec): number[] {
  return [at(m4, 0), at(m4, 1), at(m4, 2), at(m4, 4), at(m4, 5), at(m4, 6), at(m4, 8), at(m4, 9), at(m4, 10)];
}

/** Rotation by `angle` radians about axis 0, 1 or 2 (X, Y, Z). */
function axisRotation(axis: number, angle: number): number[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === 0) return [1, 0, 0, 0, c, s, 0, -s, c];
  if (axis === 1) return [c, 0, -s, 0, 1, 0, s, 0, c];
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}

/** The 3×3 rotation of euler angles (radians, by axis) in order `xyz`. */
function eulerMatrix(angles: Vec, xyz: number): number[] {
  const [i, j, k] = rotationOrder(xyz);
  const first = axisRotation(i, at(angles, i));
  const second = axisRotation(j, at(angles, j));
  const third = axisRotation(k, at(angles, k));
  return multiply(multiply(first, second, 3), third, 3);
}

/**
 * Euler angles (radians, by axis) of the 3×3 rotation `r` in order `xyz`. At
 * gimbal lock the last rotation is 0.
 */
function eulerAngles(r: Vec, xyz: number): number[] {
  const [i, j, k] = rotationOrder(xyz);
  const p = (j - i + 3) % 3 === 1 ? 1 : -1; // +1 for the cyclic orders XYZ, YZX, ZXY
  const e = (row: number, col: number): number => at(r, row * 3 + col);
  const out = [0, 0, 0];
  const sinMiddle = -p * e(i, k);
  if (Math.abs(sinMiddle) < 1 - 1e-9) {
    out[j] = Math.asin(sinMiddle);
    out[i] = Math.atan2(p * e(j, k), e(k, k));
    out[k] = Math.atan2(p * e(i, j), e(i, i));
  } else {
    out[j] = sinMiddle > 0 ? Math.PI / 2 : -Math.PI / 2;
    out[i] = Math.atan2(-p * e(k, j), e(j, j));
  }
  return out;
}

/**
 * Scale and shear as one 3×3 block: rows {sx,0,0}, {sy·xy,sy,0},
 * {sz·xz,sz·yz,sz}: the scale times the shear matrix of shears {xy, xz, yz}.
 * // houdini-check: the shear convention.
 */
function scaleShear(s: Vec, shears: Vec): number[] {
  const sx = at(s, 0);
  const sy = at(s, 1);
  const sz = at(s, 2);
  return [sx, 0, 0, sy * at(shears, 0), sy, 0, sz * at(shears, 1), sz * at(shears, 2), sz];
}

/** The rotation whose Z row is `zAxis` normalized, its Y row towards `up`. A zero `zAxis` gives the identity. */
function frameFromZ(zAxis: Vec, up: Vec): number[] {
  const z = normalize3(zAxis);
  if (length3(z) === 0) return identity(3);
  let x = normalize3(cross3(up, z));
  if (length3(x) === 0) {
    // `up` along z: the world axis least along z will do.
    const ax = Math.abs(at(z, 0));
    const ay = Math.abs(at(z, 1));
    const az = Math.abs(at(z, 2));
    const other = ax <= ay && ax <= az ? [1, 0, 0] : ay <= az ? [0, 1, 0] : [0, 0, 1];
    x = normalize3(cross3(other, z));
  }
  const y = cross3(z, x);
  return [...x, ...y, ...z];
}

// ── maketransform and cracktransform ────────────────────────────────────────

/** `maketransform(xyz, angles)`: the rotation of euler angles in degrees. */
export function eulerxform(xyz: number, anglesDeg: Vec): number[] {
  return eulerMatrix(scale3(anglesDeg, RADIANS), xyz);
}

/** `maketransform(zaxis, yaxis)`: Z along `zaxis`, Y towards `yaxis`, normalized. // houdini-check: normalization. */
export function framexform(zAxis: Vec, yAxis: Vec): number[] {
  return frameFromZ(zAxis, yAxis);
}

/** `maketransform(zaxis, yaxis, translate)`. */
export function framexform4(zAxis: Vec, yAxis: Vec, t: Vec): number[] {
  return affine(frameFromZ(zAxis, yAxis), t);
}

/** The pivot frame and its inverse: into = PR · T(p), out of = T(-p) · PR⁻¹. */
function pivotFrames(xyz: number, p: Vec, prDeg: Vec): { into: number[]; outOf: number[] } {
  const pr = eulerxform(xyz, prDeg);
  return {
    into: multiply(affine(pr, ZERO3), affine(identity(3), p), 4),
    outOf: multiply(affine(identity(3), scale3(p, -1)), affine(mtranspose(pr, 3), ZERO3), 4),
  };
}

/**
 * `maketransform(trs, xyz, t, r, s, p, pr, shears)`: scale (with shears),
 * rotation (degrees) and translation multiplied in order `trs`, about the pivot
 * `p` whose frame is rotated by `pr` (degrees, order `xyz`):
 * T(-p) · PR⁻¹ · (S, R, T in order) · PR · T(p).
 * // houdini-check: the pivot rotation.
 */
export function maketransform(
  trs: number,
  xyz: number,
  t: Vec,
  rDeg: Vec,
  s: Vec = [1, 1, 1],
  p: Vec = ZERO3,
  prDeg: Vec = ZERO3,
  shears: Vec = ZERO3,
): number[] {
  const letters = TRS_ORDERS[clampOrder(trs)] ?? "SRT";
  let core = identity(4);
  for (const letter of letters) {
    const part =
      letter === "T"
        ? affine(identity(3), t)
        : affine(letter === "S" ? scaleShear(s, shears) : eulerxform(xyz, rDeg), ZERO3);
    core = multiply(core, part, 4);
  }
  const { into, outOf } = pivotFrames(xyz, p, prDeg);
  return multiply(multiply(outOf, core, 4), into, 4);
}

type Cracked = { s: number[]; shears: number[]; r: number[] };

/** Scale, shears and rotation of `l = K · R` (K from `scaleShear`), by Gram-Schmidt on the rows. */
function crackScaleThenRotate(l: Vec): Cracked {
  const r0 = [at(l, 0), at(l, 1), at(l, 2)];
  const r1 = [at(l, 3), at(l, 4), at(l, 5)];
  const r2 = [at(l, 6), at(l, 7), at(l, 8)];
  const u0 = normalize3(r0);
  const xy0 = dot3(r1, u0);
  const r1o = sub3(r1, scale3(u0, xy0));
  const u1 = normalize3(r1o);
  const xz0 = dot3(r2, u0);
  const yz0 = dot3(r2, u1);
  const r2o = sub3(sub3(r2, scale3(u0, xz0)), scale3(u1, yz0));
  const u2 = normalize3(r2o);
  const s = [length3(r0), length3(r1o), length3(r2o)];
  return signed(s, shearsOf(s, xy0, xz0, yz0), [...u0, ...u1, ...u2], l);
}

/** Scale, shears and rotation of `l = R · K`, by Gram-Schmidt on the columns from the last. */
function crackRotateThenScale(l: Vec): Cracked {
  const c0 = [at(l, 0), at(l, 3), at(l, 6)];
  const c1 = [at(l, 1), at(l, 4), at(l, 7)];
  const c2 = [at(l, 2), at(l, 5), at(l, 8)];
  const u2 = normalize3(c2);
  const yz0 = dot3(c1, u2);
  const c1o = sub3(c1, scale3(u2, yz0));
  const u1 = normalize3(c1o);
  const xz0 = dot3(c0, u2);
  const xy0 = dot3(c0, u1);
  const c0o = sub3(sub3(c0, scale3(u2, xz0)), scale3(u1, xy0));
  const u0 = normalize3(c0o);
  const s = [length3(c0o), length3(c1o), length3(c2)];
  const r = [at(u0, 0), at(u1, 0), at(u2, 0), at(u0, 1), at(u1, 1), at(u2, 1), at(u0, 2), at(u1, 2), at(u2, 2)];
  return signed(s, shearsOf(s, xy0, xz0, yz0), r, l);
}

/** The shears from the projections sy·xy, sz·xz, sz·yz. */
function shearsOf(s: Vec, xy0: number, xz0: number, yz0: number): number[] {
  const sy = at(s, 1);
  const sz = at(s, 2);
  return [sy === 0 ? 0 : xy0 / sy, sz === 0 ? 0 : xz0 / sz, sz === 0 ? 0 : yz0 / sz];
}

/** A mirroring matrix gives negative scales and a proper rotation. // houdini-check: which scales turn negative. */
function signed(s: number[], shears: number[], r: number[], l: Vec): Cracked {
  if (mdeterminant(l, 3) >= 0) return { s, shears, r };
  return { s: scale3(s, -1), shears, r: r.map((x) => -x) };
}

/**
 * `cracktransform(trs, xyz, c, p, pr, m)`: part `c` of `m` as built by
 * `maketransform` with the same orders, pivot and pivot rotation: 0 translate,
 * 1 rotate in degrees, 2 scale, 3 shears, 4 rotate in radians; any other `c`
 * gives the zero vector.
 */
export function cracktransform(trs: number, xyz: number, c: number, p: Vec, prDeg: Vec, m: Vec): number[] {
  const parts = crackParts(trs, xyz, p, prDeg, m);
  const which = Math.trunc(c);
  if (which === 0) return parts.t;
  if (which === 1) return scale3(parts.rRad, DEGREES);
  if (which === 2) return parts.s;
  if (which === 3) return parts.shears;
  if (which === 4) return parts.rRad;
  return [0, 0, 0];
}

/**
 * `void cracktransform(trs, xyz, p[, pr], m, &t, &r, &s[, &shears])`: every part
 * at once, as [t, r in degrees, s, shears].
 * // houdini-check: r in degrees, as the c = 1 form.
 */
export function cracktransformall(trs: number, xyz: number, p: Vec, prDeg: Vec, m: Vec): number[][] {
  const parts = crackParts(trs, xyz, p, prDeg, m);
  return [parts.t, scale3(parts.rRad, DEGREES), parts.s, parts.shears];
}

type CrackedParts = { t: number[]; rRad: number[]; s: number[]; shears: number[] };

/** Translation, rotation (radians), scale and shears of `m`, as `maketransform` would build it. */
function crackParts(trs: number, xyz: number, p: Vec, prDeg: Vec, m: Vec): CrackedParts {
  const { into, outOf } = pivotFrames(xyz, p, prDeg);
  const core = multiply(multiply(into, m, 4), outOf, 4);
  const letters = TRS_ORDERS[clampOrder(trs)] ?? "SRT";
  const l = linear(core);
  const cracked = letters.indexOf("S") < letters.indexOf("R") ? crackScaleThenRotate(l) : crackRotateThenScale(l);
  // The translation row of `core` is t times the linear parts after T.
  let after = identity(3);
  for (const letter of letters.slice(letters.indexOf("T") + 1)) {
    after = multiply(after, letter === "S" ? scaleShear(cracked.s, cracked.shears) : cracked.r, 3);
  }
  const inv = minvert(after, 3);
  const x = at(core, 12);
  const y = at(core, 13);
  const z = at(core, 14);
  const t = [0, 1, 2].map((j) => x * at(inv, j) + y * at(inv, 3 + j) + z * at(inv, 6 + j));
  return { t, rRad: eulerAngles(cracked.r, xyz), s: cracked.s, shears: cracked.shears };
}

// ── In-place transforms: translate, rotate, scale and their pre* forms ─────
//
// `m` is n×n (2, 3 or 4). Without pre the new transform applies after `m`
// (m · X, row vectors); with pre, before it (X · m). Applying scale, rotate,
// translate in turn to the identity gives maketransform(XFORM_SRT, …).
// // houdini-check: which side translate/rotate/scale multiply on.

/** A 3×3 linear part as an n×n matrix (n 3 or 4); for n 2 the upper-left 2×2. */
function embed(l3: Vec, n: number): number[] {
  if (n === 4) return affine(l3, ZERO3);
  if (n === 3) return l3.slice(0, 9);
  return [at(l3, 0), at(l3, 1), at(l3, 3), at(l3, 4)];
}

/** `m · x`, or `x · m` with `pre`. */
function compose(m: Vec, x: Vec, n: number, pre: boolean): number[] {
  return pre ? multiply(x, m, n) : multiply(m, x, n);
}

/** `translate(m, t)` / `pretranslate(m, t)` of a 4×4 matrix; a vector4's w is ignored. // houdini-check: the vector4 form. */
export function mtranslate(m: Vec, t: Vec, pre: boolean): number[] {
  return compose(m, affine(identity(3), t), 4, pre);
}

/** `scale(m, s)` / `prescale(m, s)`: `s` has n components for a matrix2, 3 otherwise. */
export function mscale(m: Vec, s: Vec, n: number, pre: boolean): number[] {
  const l = n === 2 ? [at(s, 0), 0, 0, 0, at(s, 1), 0, 0, 0, 1] : [at(s, 0), 0, 0, 0, at(s, 1), 0, 0, 0, at(s, 2)];
  return compose(m, embed(l, n), n, pre);
}

/** `rotate(m2, amount)`: a matrix2 turned counterclockwise by `amount` radians. */
export function mrotate2(m: Vec, angle: number): number[] {
  return compose(m, embed(axisRotation(2, angle), 2), 2, false);
}

/**
 * `rotate(m, amount, axis)` / `prerotate`: `amount` radians about `axis`. SideFX
 * asks for a normalized axis; we normalize it, and a zero axis changes nothing.
 * // houdini-check: normalization.
 */
export function mrotateaxis(m: Vec, angle: number, axis: Vec, n: number, pre: boolean): number[] {
  return compose(m, embed(qtomatrix(qangleaxis(angle, axis)), n), n, pre);
}

/** `rotate(m, angles, xyz)` / `prerotate`: euler angles in radians, order `xyz`, as `maketransform` rotates. */
export function mrotateeuler(m: Vec, angles: Vec, xyz: number, n: number, pre: boolean): number[] {
  return compose(m, embed(eulerMatrix(angles, xyz), n), n, pre);
}

/**
 * `rotate(m, angle, axis)` / `prerotate` with an int axis: XAXIS 1, YAXIS 2,
 * ZAXIS 4. Any other value changes nothing. // houdini-check: other values.
 */
export function mrotateint(m: Vec, angle: number, axis: number, n: number, pre: boolean): number[] {
  const index = axis === 1 ? 0 : axis === 2 ? 1 : axis === 4 ? 2 : -1;
  if (index < 0) return m.slice(0, n * n);
  return compose(m, embed(axisRotation(index, angle), n), n, pre);
}

// ── lookat ──────────────────────────────────────────────────────────────────

/**
 * `lookat(from, to, up)`: the rotation turning -Z towards `to - from`, with Y
 * towards `up`. `from == to` gives the identity.
 */
export function lookat(from: Vec, to: Vec, up: Vec = [0, 1, 0]): number[] {
  return frameFromZ(sub3(from, to), up);
}

/** `lookat(from, to, roll)`: `lookat` with Y up, rolled about its Z by `roll` radians. // houdini-check: radians. */
export function lookatroll(from: Vec, to: Vec, roll: number): number[] {
  return multiply(axisRotation(2, roll), lookat(from, to), 3);
}

/** The euler angles (radians, order `xyz`) of a rotation; `lookat`'s angle forms. // houdini-check: radians. */
export function mtoeuler(m: Vec, xyz: number): number[] {
  return eulerAngles(m, xyz);
}

// ── Quaternions ─────────────────────────────────────────────────────────────

function normalize4(q: Vec): number[] {
  const len = Math.hypot(at(q, 0), at(q, 1), at(q, 2), at(q, 3));
  return len === 0 ? [...IDENTITY_Q] : [at(q, 0) / len, at(q, 1) / len, at(q, 2) / len, at(q, 3) / len];
}

/** `quaternion(angle, axis)`: `angle` radians about `axis` (normalized here). // houdini-check: normalization. */
export function qangleaxis(angle: number, axis: Vec): number[] {
  const a = normalize3(axis);
  const s = Math.sin(angle / 2);
  return [at(a, 0) * s, at(a, 1) * s, at(a, 2) * s, Math.cos(angle / 2)];
}

/** `quaternion(angleaxis)`: the length is the angle in radians, the direction the axis. */
export function qfromaxis(angleAxis: Vec): number[] {
  return qangleaxis(length3(angleAxis), angleAxis);
}

/** `quaternion(m)`: the unit quaternion of a 3×3 rotation (Shepperd's method). */
export function qfrommatrix(r: Vec): number[] {
  // m(a, b) is the column-vector matrix, the transpose of r.
  const m = (a: number, b: number): number => at(r, b * 3 + a);
  const trace = m(0, 0) + m(1, 1) + m(2, 2);
  let q: number[];
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    q = [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4];
  } else if (m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2)) {
    const s = Math.sqrt(1 + m(0, 0) - m(1, 1) - m(2, 2)) * 2;
    q = [s / 4, (m(0, 1) + m(1, 0)) / s, (m(0, 2) + m(2, 0)) / s, (m(2, 1) - m(1, 2)) / s];
  } else if (m(1, 1) > m(2, 2)) {
    const s = Math.sqrt(1 + m(1, 1) - m(0, 0) - m(2, 2)) * 2;
    q = [(m(0, 1) + m(1, 0)) / s, s / 4, (m(1, 2) + m(2, 1)) / s, (m(0, 2) - m(2, 0)) / s];
  } else {
    const s = Math.sqrt(1 + m(2, 2) - m(0, 0) - m(1, 1)) * 2;
    q = [(m(0, 2) + m(2, 0)) / s, (m(1, 2) + m(2, 1)) / s, s / 4, (m(1, 0) - m(0, 1)) / s];
  }
  return q.every(Number.isFinite) ? normalize4(q) : [...IDENTITY_Q];
}

/** `qconvert(q)` as a matrix3: the rotation of a unit quaternion. */
export function qtomatrix(q: Vec): number[] {
  const x = at(q, 0);
  const y = at(q, 1);
  const z = at(q, 2);
  const w = at(q, 3);
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
  ];
}

/** `qconvert(q, offset)`: the rotation, then a translation by `offset`. */
export function qtomatrix4(q: Vec, offset: Vec): number[] {
  return affine(qtomatrix(q), offset);
}

/** `qconvert(q)` as a vector: the axis scaled by the angle in radians. */
export function qtoangleaxis(q: Vec): number[] {
  const u = [at(q, 0), at(q, 1), at(q, 2)];
  const len = length3(u);
  if (len === 0) return [0, 0, 0];
  return scale3(u, (2 * Math.atan2(len, at(q, 3))) / len);
}

/** `qrotate(q, v)`: `v` rotated by the unit quaternion `q` (not normalized here). */
export function qrotate(q: Vec, v: Vec): number[] {
  const w = at(q, 3);
  const u = [at(q, 0), at(q, 1), at(q, 2)];
  const t = scale3(cross3(u, v), 2);
  const ut = cross3(u, t);
  return [0, 1, 2].map((i) => at(v, i) + w * at(t, i) + at(ut, i));
}

/** `qmultiply(a, b)`: the Hamilton product; rotating by it rotates by `b`, then `a`. // houdini-check: the order. */
export function qmultiply(a: Vec, b: Vec): number[] {
  const ax = at(a, 0);
  const ay = at(a, 1);
  const az = at(a, 2);
  const aw = at(a, 3);
  const bx = at(b, 0);
  const by = at(b, 1);
  const bz = at(b, 2);
  const bw = at(b, 3);
  return [
    aw * bx + bw * ax + (ay * bz - az * by),
    aw * by + bw * ay + (az * bx - ax * bz),
    aw * bz + bw * az + (ax * by - ay * bx),
    aw * bw - (ax * bx + ay * by + az * bz),
  ];
}

/** `qinvert(q)`: the conjugate over the squared length; the zero quaternion stays zero. */
export function qinvert(q: Vec): number[] {
  const n = at(q, 0) ** 2 + at(q, 1) ** 2 + at(q, 2) ** 2 + at(q, 3) ** 2;
  if (n === 0) return [0, 0, 0, 0];
  return [-at(q, 0) / n, -at(q, 1) / n, -at(q, 2) / n, at(q, 3) / n];
}

/** `slerp(a, b, bias)`: the shortest arc from `a` (bias 0) to `b` (bias 1), normalized. // houdini-check: shortest arc. */
export function qslerp(a: Vec, b: Vec, bias: number): number[] {
  let d = at(a, 0) * at(b, 0) + at(a, 1) * at(b, 1) + at(a, 2) * at(b, 2) + at(a, 3) * at(b, 3);
  const sign = d < 0 ? -1 : 1;
  d *= sign;
  let wa = 1 - bias;
  let wb = bias;
  if (d < 0.9995) {
    const theta = Math.acos(d);
    const s = Math.sin(theta);
    wa = Math.sin((1 - bias) * theta) / s;
    wb = Math.sin(bias * theta) / s;
  }
  wb *= sign;
  return normalize4([0, 1, 2, 3].map((i) => wa * at(a, i) + wb * at(b, i)));
}

/**
 * `slerp(m1, m2, bias)` of matrix3 or matrix (n 3 or 4): each linear part split
 * into scale, shears and rotation (as `cracktransform` with S before R), the
 * rotations slerped and the rest (the translation too) blended linearly.
 * // houdini-check: Houdini blends by polar decomposition.
 */
export function mslerp(m1: Vec, m2: Vec, bias: number, n: number): number[] {
  const a = crackScaleThenRotate(n === 4 ? linear(m1) : m1);
  const b = crackScaleThenRotate(n === 4 ? linear(m2) : m2);
  const mix = (x: Vec, y: Vec): number[] => x.map((v, i) => v + (at(y, i) - v) * bias);
  const r = qtomatrix(qslerp(qfrommatrix(a.r), qfrommatrix(b.r), bias));
  const l = multiply(scaleShear(mix(a.s, b.s), mix(a.shears, b.shears)), r, 3);
  if (n === 3) return l;
  return affine(l, mix([at(m1, 12), at(m1, 13), at(m1, 14)], [at(m2, 12), at(m2, 13), at(m2, 14)]));
}

/** `eulertoquaternion(angles, xyz)`: euler angles in radians. */
export function eulertoq(angles: Vec, xyz: number): number[] {
  return qfrommatrix(eulerMatrix(angles, xyz));
}

/** `quaterniontoeuler(q, xyz)`: euler angles in radians. */
export function qtoeuler(q: Vec, xyz: number): number[] {
  return eulerAngles(qtomatrix(normalize4(q)), xyz);
}

/**
 * `dihedral(a, b)` as a quaternion: the shortest rotation turning the direction
 * of `a` onto that of `b`. Opposite vectors turn half a turn about an axis
 * perpendicular to `a`; a zero vector gives the identity.
 */
export function dihedralq(a: Vec, b: Vec): number[] {
  const na = normalize3(a);
  const nb = normalize3(b);
  if (length3(na) === 0 || length3(nb) === 0) return [...IDENTITY_Q];
  const d = dot3(na, nb);
  if (d < -1 + 1e-9) {
    const other = Math.abs(at(na, 0)) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const axis = normalize3(cross3(na, other));
    return [at(axis, 0), at(axis, 1), at(axis, 2), 0];
  }
  const c = cross3(na, nb);
  return normalize4([at(c, 0), at(c, 1), at(c, 2), 1 + d]);
}

/** `dihedral(a, b)` as a matrix3. */
export function dihedralm(a: Vec, b: Vec): number[] {
  return qtomatrix(dihedralq(a, b));
}
