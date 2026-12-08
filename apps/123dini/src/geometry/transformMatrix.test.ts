import { describe, expect, it } from "vitest";
import {
  axisRotation,
  composeTransform,
  eulerRotation,
  frameRotation,
  IDENTITY,
  multiply,
  normalMatrix,
  quaternionRotation,
  scaling,
  translation,
  type Matrix4,
  type TransformParts,
} from "./transformMatrix.js";

/** `p * m`, row vector. */
function apply(m: Matrix4, p: readonly [number, number, number]): number[] {
  return [0, 1, 2].map((c) => p[0] * (m[c] as number) + p[1] * (m[4 + c] as number) + p[2] * (m[8 + c] as number) + (m[12 + c] as number));
}

function closeTo(actual: readonly number[], expected: readonly number[]): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) expect(actual[i]).toBeCloseTo(expected[i] as number, 5);
}

const parts: TransformParts = {
  translate: [0, 0, 0],
  rotate: [0, 0, 0],
  scale: [1, 1, 1],
  pivot: [0, 0, 0],
  transformOrder: "srt",
  rotateOrder: "xyz",
};

describe("transform matrices", () => {
  it("rotates right-handed about each axis", () => {
    closeTo(apply(axisRotation(0, 90), [0, 1, 0]), [0, 0, 1]);
    closeTo(apply(axisRotation(1, 90), [0, 0, 1]), [1, 0, 0]);
    closeTo(apply(axisRotation(2, 90), [1, 0, 0]), [0, 1, 0]);
  });

  it("applies the left matrix first", () => {
    // Scale by 2, then move by 1: (1,0,0) → (3,0,0).
    closeTo(apply(multiply(scaling([2, 2, 2]), translation([1, 0, 0])), [1, 0, 0]), [3, 0, 0]);
  });

  it("follows the rotate order", () => {
    // X then Y: +Y → +Z → +X. Y then X: +Y stays, then → +Z.
    closeTo(apply(eulerRotation([90, 90, 0], "xyz"), [0, 1, 0]), [1, 0, 0]);
    closeTo(apply(eulerRotation([90, 90, 0], "yxz"), [0, 1, 0]), [0, 0, 1]);
  });

  it("composes scale, rotate, translate in order, about the pivot", () => {
    closeTo(apply(composeTransform({ ...parts, translate: [1, 0, 0], scale: [2, 2, 2] }), [1, 0, 0]), [3, 0, 0]);
    closeTo(apply(composeTransform({ ...parts, translate: [1, 0, 0], scale: [2, 2, 2], transformOrder: "trs" }), [1, 0, 0]), [4, 0, 0]);
    // Scaling about (1,0,0) leaves that point where it is.
    closeTo(apply(composeTransform({ ...parts, scale: [3, 3, 3], pivot: [1, 0, 0] }), [1, 0, 0]), [1, 0, 0]);
  });

  it("turns by a quaternion {x,y,z,w}", () => {
    const half = Math.SQRT1_2;
    closeTo(apply(quaternionRotation(0, half, 0, half), [0, 0, 1]), [1, 0, 0]);
    expect(quaternionRotation(0, 0, 0, 0)).toBe(IDENTITY);
  });

  it("frames +Z onto a direction with +Y towards up", () => {
    const m = frameRotation([1, 0, 0], [0, 1, 0]);
    closeTo(apply(m, [0, 0, 1]), [1, 0, 0]);
    closeTo(apply(m, [0, 1, 0]), [0, 1, 0]);
    // Up parallel to the direction still gives a rotation.
    const parallel = frameRotation([0, 1, 0], [0, 1, 0]);
    closeTo(apply(parallel, [0, 0, 1]), [0, 1, 0]);
  });

  it("gives a normal matrix that keeps normals perpendicular under non-uniform scale", () => {
    const m = scaling([2, 1, 1]);
    const n = normalMatrix(m);
    // A 45° slope's normal (1,1,0)/√2 becomes (0.5,1,0) direction.
    const nx = 1 * (n[0] as number) + 1 * (n[3] as number);
    const ny = 1 * (n[1] as number) + 1 * (n[4] as number);
    expect(ny / nx).toBeCloseTo(2);
    expect(normalMatrix(scaling([0, 1, 1])).every((value) => value === 0)).toBe(true);
  });
});
