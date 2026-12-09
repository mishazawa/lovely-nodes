import { describe, expect, it } from "vitest";
import { edgeAngles } from "./edgeAngles.js";
import { cubeFixture, gridFixture } from "./fixtures.js";

describe("edgeAngles", () => {
  it("is 90 at every edge of a cube", () => {
    for (const angle of edgeAngles(cubeFixture())) expect(angle).toBeCloseTo(90);
  });

  it("is 0 inside a flat grid and NaN on its border", () => {
    const angles = Array.from(edgeAngles(gridFixture(3, 3)));
    expect(angles.filter((a) => a === 0)).toHaveLength(4);
    expect(angles.filter((a) => Number.isNaN(a))).toHaveLength(8);
  });
});
