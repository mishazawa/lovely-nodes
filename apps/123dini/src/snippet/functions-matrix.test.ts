import { describe, expect, it } from "vitest";
import { evaluateExpression } from "./expression.js";
import {
  cracktransform,
  dihedralq,
  eulertoq,
  maketransform,
  mdeterminant,
  minvert,
  mslerp,
  qfrommatrix,
  qmultiply,
  qrotate,
  qslerp,
  qtoeuler,
  qtomatrix,
} from "./runtime-matrix.js";
import { errorsOf, pointValue, rounded, typeOfLast } from "./snippet.test-helpers.js";

/** A vector or matrix read back from a snippet, rounded; -0 becomes 0. A scalar is a one-element array. */
function value(source: string, name = "out"): number[] {
  const v = rounded(pointValue(source, name), 4);
  if (typeof v === "string") throw new Error("expected a number");
  return (typeof v === "number" ? [v] : v).map((x) => (x === 0 ? 0 : x));
}

function expectClose(actual: readonly number[], expected: readonly number[], digits = 6): void {
  expect(actual.length).toBe(expected.length);
  actual.forEach((x, i) => expect(x).toBeCloseTo(expected[i] as number, digits));
}

/** A row vector (a point) times a 4×4 matrix. */
function apply4(v: readonly number[], m: readonly number[]): number[] {
  return [0, 1, 2].map((j) => {
    let sum = m[12 + j] as number;
    for (let i = 0; i < 3; i++) sum += (v[i] as number) * (m[i * 4 + j] as number);
    return sum;
  });
}

describe("ident, transpose, invert, determinant", () => {
  it("ident gives the identity of the type its context asks for", () => {
    expect(value("2@out = ident();")).toEqual([1, 0, 0, 1]);
    expect(value("3@out = ident();")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(value("4@out = ident();")).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    expect(errorsOf("printf('%g', ident());")[0]).toMatch(/ident/);
  });

  it("transposes every size", () => {
    expect(value("2@out = transpose(matrix2(1, 2, 3, 4));")).toEqual([1, 3, 2, 4]);
    expect(value("3@out = transpose(matrix3(1, 2, 3, 4, 5, 6, 7, 8, 9));")).toEqual([1, 4, 7, 2, 5, 8, 3, 6, 9]);
    expect(value("matrix m = set(1,2,3,4, 5,6,7,8, 9,10,11,12, 13,14,15,16); 4@out = transpose(m);")).toEqual([
      1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15, 4, 8, 12, 16,
    ]);
  });

  it("gives determinants", () => {
    expect(value("f@out = determinant(matrix2(1, 2, 3, 4));")).toEqual([-2]);
    expect(value("f@out = determinant(matrix3(2, 0, 0, 0, 3, 0, 0, 0, 4));")).toEqual([24]);
    expect(value("f@out = determinant(matrix(2));")).toEqual([16]);
    expect(mdeterminant([0, 1, 0, 1, 0, 0, 0, 0, 1], 3)).toBe(-1);
    expect(mdeterminant([1, 2, 2, 4], 2)).toBe(0);
  });

  it("inverts, and M * invert(M) is the identity", () => {
    expect(value("2@out = invert(matrix2(1, 2, 3, 4));")).toEqual([-2, 1, 1.5, -0.5]);
    expect(value("3@out = invert(matrix3(2, 0, 0, 0, 4, 0, 0, 0, 8));")).toEqual([0.5, 0, 0, 0, 0.25, 0, 0, 0, 0.125]);
    const m = maketransform(0, 0, [1, 2, 3], [10, 20, 30], [2, 3, 4]);
    const product = [0, 1, 2, 3].flatMap((i) =>
      [0, 1, 2, 3].map((j) => [0, 1, 2, 3].reduce((s, k) => s + (m[i * 4 + k] as number) * (minvert(m, 4)[k * 4 + j] as number), 0)),
    );
    expectClose(product, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it("gives a singular matrix back unchanged", () => {
    // houdini-check: Houdini leaves the result undefined.
    expect(value("2@out = invert(matrix2(1, 2, 2, 4));")).toEqual([1, 2, 2, 4]);
    expect(minvert([0, 0, 0, 0], 2)).toEqual([0, 0, 0, 0]);
  });

  it("leaves its inputs unchanged", () => {
    const m = [1, 2, 3, 4];
    minvert(m, 2);
    mdeterminant(m, 2);
    expect(m).toEqual([1, 2, 3, 4]);
    expect(value("matrix2 m = matrix2(1, 2, 3, 4); matrix2 i = invert(m); matrix2 t = transpose(m); 2@out = m;")).toEqual([1, 2, 3, 4]);
  });
});

describe("maketransform and the XFORM_* orders", () => {
  it("defines the math.h orders", () => {
    expect(value("i@out = XFORM_SRT + XFORM_TRS * 10 + XFORM_XYZ * 100 + XFORM_ZYX * 1000;")).toEqual([5050]);
  });

  it("scales, rotates (degrees) and translates in order SRT", () => {
    expect(value("4@m = maketransform(XFORM_SRT, XFORM_XYZ, {1, 2, 3}, {0, 0, 90}, {2, 2, 2}); v@out = {1, 0, 0} * 4@m;")).toEqual([1, 4, 3]);
    // TRS: translate first, then rotate and scale the moved point.
    expect(value("4@m = maketransform(XFORM_TRS, XFORM_XYZ, {1, 0, 0}, {0, 0, 90}, {2, 2, 2}); v@out = {1, 0, 0} * 4@m;")).toEqual([0, 4, 0]);
    expect(value("4@m = maketransform(XFORM_SRT, XFORM_XYZ, {1, 2, 3}, {0, 0, 0}); v@out = {0, 0, 0} * 4@m;")).toEqual([1, 2, 3]);
  });

  it("rotates counterclockwise about each axis, X first in XYZ", () => {
    expect(value("v@out = {0, 1, 0} * maketransform(XFORM_XYZ, {90, 0, 0});")).toEqual([0, 0, 1]);
    expect(value("v@out = {0, 0, 1} * maketransform(XFORM_XYZ, {0, 90, 0});")).toEqual([1, 0, 0]);
    expect(value("v@out = {1, 0, 0} * maketransform(XFORM_XYZ, {0, 0, 90});")).toEqual([0, 1, 0]);
    // X then Y: {0,1,0} → {0,0,1} → {1,0,0}. Y then X: {0,1,0} stays, then → {0,0,1}.
    expect(value("v@out = {0, 1, 0} * maketransform(XFORM_XYZ, {90, 90, 0});")).toEqual([1, 0, 0]);
    expect(value("v@out = {0, 1, 0} * maketransform(XFORM_YXZ, {90, 90, 0});")).toEqual([0, 0, 1]);
  });

  it("scales about the pivot", () => {
    expect(value("4@m = maketransform(XFORM_SRT, XFORM_XYZ, {0, 0, 0}, {0, 0, 0}, {2, 2, 2}, {1, 1, 1}); v@out = {1, 1, 1} * 4@m;")).toEqual([1, 1, 1]);
    expect(value("4@m = maketransform(XFORM_SRT, XFORM_XYZ, {0, 0, 0}, {0, 0, 0}, {2, 2, 2}, {1, 0, 0}); v@out = {2, 0, 0} * 4@m;")).toEqual([3, 0, 0]);
  });

  it("builds a frame from a z axis and an up vector", () => {
    expect(value("3@out = maketransform({0, 0, 1}, {0, 1, 0});")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    // houdini-check: the axes are normalized.
    expect(value("3@out = maketransform({2, 0, 0}, {0, 5, 0});")).toEqual([0, 0, -1, 0, 1, 0, 1, 0, 0]);
    expect(value("4@out = maketransform({0, 0, 1}, {0, 1, 0}, {4, 5, 6});")).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 5, 6, 1]);
  });

  it("clamps an order out of range", () => {
    expect(value("3@out = maketransform(-3, {0, 0, 90});")).toEqual(value("3@out = maketransform(XFORM_XYZ, {0, 0, 90});"));
    expect(value("3@out = maketransform(17, {30, 40, 50});")).toEqual(value("3@out = maketransform(XFORM_ZYX, {30, 40, 50});"));
  });

  it("takes only int orders", () => {
    expect(errorsOf("3@out = maketransform(0.5, {0, 0, 90});")[0]).toMatch(/^no version of maketransform\(\)/);
  });
});

describe("cracktransform", () => {
  const t = [1, -2, 3];
  const r = [20, -35, 50];
  const s = [2, 0.5, 3];
  const p = [0.5, 1, -1];
  const pr = [10, 20, -30];
  const shears = [0.2, -0.3, 0.4];

  it.each([0, 1, 2, 3, 4, 5].flatMap((trs) => [0, 1, 2, 3, 4, 5].map((xyz) => [trs, xyz])))(
    "gives back what maketransform(%i, %i, …) was built from",
    (trs, xyz) => {
      const m = maketransform(trs, xyz, t, r, s, p, pr, shears);
      expectClose(cracktransform(trs, xyz, 0, p, pr, m), t);
      expectClose(cracktransform(trs, xyz, 1, p, pr, m), r);
      expectClose(cracktransform(trs, xyz, 2, p, pr, m), s);
      expectClose(cracktransform(trs, xyz, 3, p, pr, m), shears);
      expectClose(cracktransform(trs, xyz, 4, p, pr, m), r.map((x) => (x * Math.PI) / 180));
    },
  );

  it("works in a snippet, with and without pivot rotation", () => {
    const setup = "matrix m = maketransform(XFORM_SRT, XFORM_XYZ, {1, 2, 3}, {0, 90, 0}, {2, 3, 4}, {1, 0, 0});";
    expect(value(`${setup} v@out = cracktransform(XFORM_SRT, XFORM_XYZ, 0, {1, 0, 0}, m);`)).toEqual([1, 2, 3]);
    expect(value(`${setup} v@out = cracktransform(XFORM_SRT, XFORM_XYZ, 1, {1, 0, 0}, {0, 0, 0}, m);`)).toEqual([0, 90, 0]);
    expect(value(`${setup} v@out = cracktransform(XFORM_SRT, XFORM_XYZ, 2, {1, 0, 0}, m);`)).toEqual([2, 3, 4]);
    expect(value(`${setup} v@out = cracktransform(XFORM_SRT, XFORM_XYZ, 9, {1, 0, 0}, m);`)).toEqual([0, 0, 0]);
  });

  it("gives negative scales for a mirroring matrix", () => {
    // houdini-check: which scales turn negative.
    const m = maketransform(0, 0, [0, 0, 0], [0, 0, 0], [-1, 1, 1]);
    const scale = cracktransform(0, 0, 2, [0, 0, 0], [0, 0, 0], m);
    expect(scale[0]! * scale[1]! * scale[2]!).toBeCloseTo(-1);
    const rebuilt = maketransform(0, 0, [0, 0, 0], cracktransform(0, 0, 1, [0, 0, 0], [0, 0, 0], m), scale);
    expectClose(rebuilt, m);
  });

  it("does not throw on a zero matrix", () => {
    expect(cracktransform(0, 0, 1, [0, 0, 0], [0, 0, 0], new Array<number>(16).fill(0)).every(Number.isFinite)).toBe(true);
  });
});

describe("lookat", () => {
  it("turns -Z towards the target, Y up", () => {
    expect(value("3@out = lookat({0, 0, 0}, {0, 0, -5});")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(value("v@out = {0, 0, -1} * lookat({1, 1, 1}, {4, 1, 1});")).toEqual([1, 0, 0]);
    expect(value("v@out = {0, 1, 0} * lookat({1, 1, 1}, {4, 1, 1});")).toEqual([0, 1, 0]);
  });

  it("takes an up vector, also one along the direction", () => {
    expect(value("v@out = {0, 1, 0} * lookat({0, 0, 0}, {0, 0, -1}, {1, 0, 0});")).toEqual([1, 0, 0]);
    const along = value("3@out = lookat({0, 0, 0}, {0, 5, 0}, {0, 1, 0});");
    expect(along.every(Number.isFinite)).toBe(true);
    expect(value("v@out = {0, 0, -1} * lookat({0, 0, 0}, {0, 5, 0}, {0, 1, 0});")).toEqual([0, 1, 0]);
    expect(value("3@out = lookat({1, 2, 3}, {1, 2, 3});")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it("rolls about the view axis (radians)", () => {
    // houdini-check: roll in radians.
    expect(value("v@out = {0, 1, 0} * lookat({0, 0, 0}, {0, 0, -1}, M_PI_2);")).toEqual([-1, 0, 0]);
  });

  it("gives euler angles with a rotation order", () => {
    // houdini-check: the angles are in radians.
    expect(value("v@out = lookat({0, 0, 0}, {-1, 0, 0}, {0, 1, 0}, XFORM_XYZ);")).toEqual([0, 1.5708, 0]);
    expect(value("v@out = lookat({0, 0, 0}, {0, 0, -1}, 0.5, XFORM_XYZ);")).toEqual([0, 0, 0.5]);
  });
});

describe("quaternions", () => {
  it("quaternion from angle and axis, angle-axis, and matrix3", () => {
    expect(value("p@out = quaternion(M_PI, {0, 0, 1});")).toEqual([0, 0, 1, 0]);
    // houdini-check: the axis is normalized.
    expect(value("p@out = quaternion(M_PI, {0, 0, 2});")).toEqual([0, 0, 1, 0]);
    expect(value("p@out = quaternion({0, M_PI_2, 0});")).toEqual([0, 0.7071, 0, 0.7071]);
    expect(value("p@out = quaternion({0, 0, 0});")).toEqual([0, 0, 0, 1]);
    expect(value("p@out = quaternion(maketransform(XFORM_XYZ, {0, 0, 90}));")).toEqual([0, 0, 0.7071, 0.7071]);
    expect(value("p@out = quaternion(matrix3(1));")).toEqual([0, 0, 0, 1]);
  });

  it("qconvert agrees with qrotate and with quaternion(matrix3)", () => {
    for (let i = 0; i < 20; i++) {
      const q = eulertoq([Math.sin(i) * 3, Math.cos(i * 1.7) * 3, Math.sin(i * 2.3) * 3], i % 6);
      const v = [1, -2, 0.5];
      const m = qtomatrix(q);
      const vm = [0, 1, 2].map((j) => v[0]! * m[j]! + v[1]! * m[3 + j]! + v[2]! * m[6 + j]!);
      expectClose(vm, qrotate(q, v));
      const back = qfrommatrix(m);
      const sign = Math.sign(back[3]! * q[3]! + back[0]! * q[0]!) || 1;
      expectClose(back.map((x) => x * sign), q);
    }
  });

  it("qconvert to a matrix3, a matrix with offset, and an angle-axis vector", () => {
    expect(value("v@out = {1, 0, 0} * matrix3(qconvert(quaternion(M_PI_2, {0, 0, 1})));")).toEqual([0, 1, 0]);
    expect(value("3@out = qconvert(quaternion(M_PI_2, {0, 0, 1}));")).toEqual([0, 1, 0, -1, 0, 0, 0, 0, 1]);
    expect(value("v@out = {1, 0, 0} * qconvert(quaternion(M_PI_2, {0, 0, 1}), {5, 0, 0});")).toEqual([5, 1, 0]);
    expect(value("v@out = qconvert(quaternion({0, 0.5, 0}));")).toEqual([0, 0.5, 0]);
    expect(value("v@out = qconvert({0, 0, 0, 1});")).toEqual([0, 0, 0]);
    expect(errorsOf("printf('%g', qconvert({0, 0, 0, 1}));")[0]).toMatch(/qconvert/);
  });

  it("qrotate, qmultiply (b first, then a) and qinvert", () => {
    expect(value("v@out = qrotate(quaternion(M_PI_2, {0, 0, 1}), {1, 0, 0});")).toEqual([0, 1, 0]);
    // houdini-check: qmultiply(a, b) rotates by b, then by a.
    const a = eulertoq([0.3, 0, 0], 0);
    const b = eulertoq([0, 0.7, 0.2], 0);
    expectClose(qrotate(qmultiply(a, b), [1, 2, 3]), qrotate(a, qrotate(b, [1, 2, 3])));
    expect(value("p@q = quaternion(0.8, {1, 1, 0}); p@out = qmultiply(p@q, qinvert(p@q));")).toEqual([0, 0, 0, 1]);
    expect(value("p@out = qinvert({0, 0, 0, 2});")).toEqual([0, 0, 0, 0.5]);
    expect(value("p@out = qinvert({0, 0, 0, 0});")).toEqual([0, 0, 0, 0]);
  });

  it("slerps along the shortest arc", () => {
    expect(value("p@out = slerp({0, 0, 0, 1}, quaternion(M_PI_2, {0, 0, 1}), 0.5);")).toEqual([0, 0, 0.3827, 0.9239]);
    expect(value("p@out = slerp({0, 0, 0, 1}, quaternion(M_PI_2, {0, 0, 1}), 0);")).toEqual([0, 0, 0, 1]);
    // houdini-check: -q is the same rotation as q; the blend goes the short way.
    const q = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    expectClose(qslerp([0, 0, 0, 1], q.map((x) => -x), 0.5), qslerp([0, 0, 0, 1], q, 0.5));
    expectClose(qslerp(q, q, 0.3), q);
  });

  it("slerps matrices: rotations along the arc, scale and translation linearly", () => {
    // houdini-check: Houdini blends by polar decomposition.
    expect(value("v@out = {1, 0, 0} * slerp(matrix3(1), maketransform(XFORM_XYZ, {0, 0, 90}), 0.5);")).toEqual([0.7071, 0.7071, 0]);
    const a = maketransform(0, 0, [0, 0, 0], [0, 0, 0], [1, 1, 1]);
    const b = maketransform(0, 0, [2, 4, 6], [0, 0, 90], [3, 3, 3]);
    const mid = mslerp(a, b, 0.5, 4);
    expectClose(apply4([1, 0, 0], mid), [1 + 2 * Math.SQRT1_2, 2 + 2 * Math.SQRT1_2, 3]);
    expect(value("4@out = slerp(matrix(1), matrix(1), 0.25);")).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it("eulertoquaternion and quaterniontoeuler round-trip in every order (radians)", () => {
    for (let order = 0; order < 6; order++) {
      const angles = [0.4, -0.9, 1.3];
      expectClose(qtoeuler(eulertoq(angles, order), order), angles);
    }
    expect(value("p@out = eulertoquaternion({0, 0, M_PI_2}, XFORM_XYZ);")).toEqual([0, 0, 0.7071, 0.7071]);
    expect(value("v@out = quaterniontoeuler(quaternion(0.5, {0, 1, 0}), XFORM_ZYX);")).toEqual([0, 0.5, 0]);
  });

  it("quaterniontoeuler at gimbal lock keeps the rotation", () => {
    const q = eulertoq([0.3, Math.PI / 2, 0.2], 0);
    expectClose(qrotate(eulertoq(qtoeuler(q, 0), 0), [1, 2, 3]), qrotate(q, [1, 2, 3]));
  });

  it("dihedral turns a onto b, as a quaternion or a matrix3", () => {
    expect(value("v@out = qrotate(vector4(dihedral({1, 0, 0}, {0, 2, 0})), {3, 0, 0});")).toEqual([0, 3, 0]);
    expect(value("v@out = {1, 0, 0} * matrix3(dihedral({1, 0, 0}, {0, 0, 5}));")).toEqual([0, 0, 1]);
    expect(value("vector4 q = dihedral({1, 0, 0}, {-1, 0, 0}); v@out = qrotate(q, {1, 0, 0});")).toEqual([-1, 0, 0]);
    // As in Houdini, a call overloaded by return type needs a context.
    expect(errorsOf("v@out = qrotate(dihedral({1, 0, 0}, {0, 2, 0}), {3, 0, 0});")[0]).toMatch(/dihedral/);
    expect(value("p@out = dihedral({0, 0, 0}, {1, 0, 0});")).toEqual([0, 0, 0, 1]);
    expectClose(qrotate(dihedralq([0, 1, 0], [0, -1, 0]), [0, 1, 0]), [0, -1, 0]);
    expect(typeOfLast("vector4 q; q = dihedral({1, 0, 0}, {0, 1, 0});")).toBe("vector4");
  });

  it("leaves its inputs unchanged", () => {
    const q = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    const v = [1, 2, 3];
    qrotate(q, v);
    qmultiply(q, q);
    qtoeuler(q, 0);
    expect(q).toEqual([0, 0, Math.SQRT1_2, Math.SQRT1_2]);
    expect(v).toEqual([1, 2, 3]);
  });
});

describe("translate, rotate, scale and their pre forms (in place)", () => {
  it("translate post-multiplies, pretranslate pre-multiplies", () => {
    // houdini-check: translate is m · T, pretranslate T · m (row vectors).
    expect(value("matrix m = 1; translate(m, {1, 2, 3}); 4@out = m;")).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1]);
    // Scale by 2, then move: the move is not scaled.
    expect(value("matrix m = 1; scale(m, {2, 2, 2}); translate(m, {1, 0, 0}); v@out = {1, 0, 0} * m;")).toEqual([3, 0, 0]);
    // Move first (pre), then the scale applies to the moved point.
    expect(value("matrix m = 1; scale(m, {2, 2, 2}); pretranslate(m, {1, 0, 0}); v@out = {1, 0, 0} * m;")).toEqual([4, 0, 0]);
    // houdini-check: a vector4's w is ignored.
    expect(value("matrix m = 1; translate(m, {1, 2, 3, 9}); v@out = {0, 0, 0} * m;")).toEqual([1, 2, 3]);
  });

  it("scales every size, prescale on matrix3 and matrix", () => {
    expect(value("matrix2 m = 1; scale(m, {2, 3}); 2@out = m;")).toEqual([2, 0, 0, 3]);
    expect(value("matrix3 m = 1; scale(m, {2, 3, 4}); 3@out = m;")).toEqual([2, 0, 0, 0, 3, 0, 0, 0, 4]);
    expect(value("matrix m = 1; translate(m, {1, 1, 1}); scale(m, {2, 3, 4}); v@out = {0, 0, 0} * m;")).toEqual([2, 3, 4]);
    expect(value("matrix m = 1; translate(m, {1, 1, 1}); prescale(m, {2, 3, 4}); v@out = {0, 0, 0} * m;")).toEqual([1, 1, 1]);
    expect(value("matrix3 m = 1; prescale(m, {2, 3, 4}); 3@out = m;")).toEqual([2, 0, 0, 0, 3, 0, 0, 0, 4]);
    expect(errorsOf("matrix2 m = 1; prescale(m, {2, 3});")[0]).toMatch(/^no version of prescale\(\)/);
  });

  it("rotates by an angle about a vector axis (radians)", () => {
    expect(value("matrix3 m = 1; rotate(m, M_PI_2, {0, 0, 1}); v@out = {1, 0, 0} * m;")).toEqual([0, 1, 0]);
    expect(value("matrix m = 1; translate(m, {1, 0, 0}); rotate(m, M_PI_2, {0, 0, 1}); v@out = {0, 0, 0} * m;")).toEqual([0, 1, 0]);
    expect(value("matrix m = 1; translate(m, {1, 0, 0}); prerotate(m, M_PI_2, {0, 0, 1}); v@out = {0, 0, 0} * m;")).toEqual([1, 0, 0]);
    // houdini-check: the axis is normalized; a zero axis changes nothing.
    expect(value("matrix3 m = 1; rotate(m, M_PI_2, {0, 0, 5}); v@out = {1, 0, 0} * m;")).toEqual([0, 1, 0]);
    expect(value("matrix3 m = 1; rotate(m, 1, {0, 0, 0}); 3@out = m;")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it("rotates a matrix2 counterclockwise", () => {
    expect(value("matrix2 m = 1; rotate(m, M_PI_2); 2@out = m;")).toEqual([0, 1, -1, 0]);
    expect(value("matrix2 m = 1; scale(m, {2, 2}); rotate(m, M_PI_2); 2@out = m;")).toEqual([0, 2, -2, 0]);
    expect(errorsOf("matrix2 m = 1; prerotate(m, 1.0);")[0]).toMatch(/^no version of prerotate\(\)/);
  });

  it("rotates by euler angles in an order, and about XAXIS, YAXIS, ZAXIS", () => {
    expect(value("i@out = XAXIS + YAXIS * 10 + ZAXIS * 100;")).toEqual([421]);
    expect(value("matrix3 m = 1; rotate(m, {M_PI_2, M_PI_2, 0}, XFORM_XYZ); v@out = {0, 1, 0} * m;")).toEqual([1, 0, 0]);
    expect(value("matrix3 m = 1; prerotate(m, {M_PI_2, M_PI_2, 0}, XFORM_YXZ); v@out = {0, 1, 0} * m;")).toEqual([0, 0, 1]);
    expect(value("matrix3 m = 1; rotate(m, M_PI_2, XAXIS); v@out = {0, 1, 0} * m;")).toEqual([0, 0, 1]);
    expect(value("matrix m = 1; rotate(m, M_PI_2, YAXIS); v@out = {0, 0, 1} * m;")).toEqual([1, 0, 0]);
    expect(value("matrix m = 1; prerotate(m, M_PI_2, ZAXIS); v@out = {1, 0, 0} * m;")).toEqual([0, 1, 0]);
    // houdini-check: an axis other than 1, 2, 4 changes nothing.
    expect(value("matrix3 m = 1; rotate(m, 1, 3); 3@out = m;")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it("scale, rotate, translate in turn build maketransform in the SRT order; the pre forms in reverse", () => {
    const make = "4@want = maketransform(XFORM_SRT, XFORM_ZXY, {1, -2, 3}, {20, -35, 50}, {2, 0.5, 3});";
    const post = "matrix m = 1; scale(m, {2, 0.5, 3}); rotate(m, radians({20, -35, 50}), XFORM_ZXY); translate(m, {1, -2, 3}); 4@out = m;";
    const pre = "matrix m = 1; pretranslate(m, {1, -2, 3}); prerotate(m, radians({20, -35, 50}), XFORM_ZXY); prescale(m, {2, 0.5, 3}); 4@out = m;";
    expect(value(post)).toEqual(value(make, "want"));
    expect(value(pre)).toEqual(value(make, "want"));
    const trs = "4@want = maketransform(XFORM_TRS, XFORM_XYZ, {1, -2, 3}, {20, -35, 50}, {2, 0.5, 3});";
    expect(value("matrix m = 1; translate(m, {1, -2, 3}); rotate(m, radians({20, -35, 50}), XFORM_XYZ); scale(m, {2, 0.5, 3}); 4@out = m;")).toEqual(
      value(trs, "want"),
    );
  });

  it("writes through an attribute and a matrix of an array", () => {
    expect(value("4@out = 1; translate(4@out, {0, 5, 0}); v@p = {0, 0, 0} * 4@out;", "p")).toEqual([0, 5, 0]);
    expect(value("matrix3 a[] = {}; a[1] = 1; scale(a[1], {2, 2, 2}); 3@out = a[1];")).toEqual([2, 0, 0, 0, 2, 0, 0, 0, 2]);
  });

  it("leaves other variables holding the same matrix unchanged", () => {
    expect(value("matrix3 a = 1; matrix3 b = a; scale(b, {2, 2, 2}); 3@out = a;")).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it("refuses an argument that is not a writable matrix of that type", () => {
    expect(errorsOf("translate(matrix(1), {1, 0, 0});")[0]).toBe(
      "translate() changes its argument 1: it must be a variable, attribute, element or member of type matrix",
    );
    expect(errorsOf("const matrix m = 1; rotate(m, 1.0, {0, 0, 1});")).not.toEqual([]);
    expect(errorsOf("matrix3 m = 1; translate(m, {1, 0, 0});")[0]).toMatch(/^no version of translate\(\)/);
  });

  it("are not in parm expressions", () => {
    expect(evaluateExpression("translate(matrix(1), {1, 0, 0})").ok).toBe(false);
  });
});

describe("cracktransform by reference", () => {
  it("fills t, r (degrees), s and shears with the pivot rotation form", () => {
    const setup =
      "matrix m = maketransform(XFORM_RTS, XFORM_YZX, {1, -2, 3}, {20, -35, 50}, {2, 0.5, 3}, {0.5, 1, -1}, {10, 20, -30}, {0.2, -0.3, 0.4});" +
      " vector t, r, s, sh; cracktransform(XFORM_RTS, XFORM_YZX, {0.5, 1, -1}, {10, 20, -30}, m, t, r, s, sh);";
    expect(value(`${setup} v@out = t;`)).toEqual([1, -2, 3]);
    // houdini-check: r in degrees, as the c = 1 form.
    expect(value(`${setup} v@out = r;`)).toEqual([20, -35, 50]);
    expect(value(`${setup} v@out = s;`)).toEqual([2, 0.5, 3]);
    expect(value(`${setup} v@out = sh;`)).toEqual([0.2, -0.3, 0.4]);
  });

  it("fills t, r and s without pivot rotation, matching the c forms", () => {
    const setup =
      "matrix m = maketransform(XFORM_SRT, XFORM_XYZ, {1, 2, 3}, {0, 90, 0}, {2, 3, 4}, {1, 0, 0});" +
      " vector t = 7, r = 7, s = 7; cracktransform(XFORM_SRT, XFORM_XYZ, {1, 0, 0}, m, t, r, s);";
    expect(value(`${setup} v@out = t;`)).toEqual([1, 2, 3]);
    expect(value(`${setup} v@out = r;`)).toEqual([0, 90, 0]);
    expect(value(`${setup} v@out = s;`)).toEqual(value(`${setup} v@out = cracktransform(XFORM_SRT, XFORM_XYZ, 2, {1, 0, 0}, m);`));
  });

  it("refuses outputs that are not writable vectors", () => {
    expect(errorsOf("vector t, r; cracktransform(0, 0, {0, 0, 0}, matrix(1), t, r, {1, 1, 1});")[0]).toBe(
      "cracktransform() changes its argument 7: it must be a variable, attribute, element or member of type vector",
    );
  });
});

describe("matrix functions in parm expressions", () => {
  it("are pure, so they work there", () => {
    expect(evaluateExpression("determinant(matrix3(2))")).toEqual({ ok: true, value: { type: "float", value: 8 }, problems: [] });
    const result = evaluateExpression("determinant(maketransform(XFORM_XYZ, {0, 0, 90}) * lookat({0, 0, 0}, {1, 0, 0}))");
    expect(result.ok && result.value.type === "float" ? Number(result.value.value.toFixed(6)) : null).toBe(1);
    expect(evaluateExpression("point(0, 'P', 0)").ok).toBe(false);
  });
});
