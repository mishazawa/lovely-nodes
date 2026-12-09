// Null passes its input on; Switch passes on the input Select Input picks.
import { describe, expect, it } from "vitest";
import { cubeFixture, quadFixture } from "../geometry/index.js";
import { nullOperation } from "./null.js";
import { switchIndex, switchOperation } from "./switch.js";

describe("Null", () => {
  it("passes its input through, the same object", () => {
    const cube = cubeFixture();
    expect(nullOperation.run([cube], {}).geometry).toBe(cube);
    expect(nullOperation.run([], {}).geometry.points.count).toBe(0);
  });
});

describe("Switch", () => {
  it("picks the wire, clamped to those there are", () => {
    expect(switchIndex({ input: 1 }, 3)).toBe(1);
    expect(switchIndex({ input: 9 }, 3)).toBe(2);
    expect(switchIndex({ input: -2 }, 3)).toBe(0);
    expect(switchIndex({ input: 0 }, 0)).toBe(-1);
    expect(switchOperation.inputsUsed?.({ input: 5 }, 2)).toEqual([1]);
  });

  it("passes on the chosen input", () => {
    const quad = quadFixture();
    const cube = cubeFixture();
    expect(switchOperation.run([quad, cube], { input: 1 }).geometry).toBe(cube);
  });

  it("is empty with no wires and warns about a chosen wire with nothing behind it", () => {
    expect(switchOperation.run([], { input: 0 })).toMatchObject({ problems: [] });
    const result = switchOperation.run([quadFixture(), undefined], { input: 1 });
    expect(result.geometry.points.count).toBe(0);
    expect(result.problems).toHaveLength(1);
  });
});
