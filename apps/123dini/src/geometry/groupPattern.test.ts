import { describe, expect, it } from "vitest";
import { cubeFixture } from "./fixtures.js";
import { isEveryElement, numbersPattern, patternMask } from "./groupPattern.js";

describe("numbersPattern", () => {
  it("writes runs as ranges", () => {
    expect(numbersPattern([7, 0, 1, 2, 5, 8, 2])).toBe("0-2 5 7-8");
    expect(numbersPattern([])).toBe("");
  });
});

describe("patternMask", () => {
  it("reads numbers, ranges with a step and exclusions", () => {
    const table = cubeFixture().primitives;
    expect([...patternMask(table, "0-4:2 ^2")]).toEqual([1, 0, 0, 0, 1, 0]);
    expect([...patternMask(table, "^1")]).toEqual([1, 0, 1, 1, 1, 1]);
  });
});

describe("isEveryElement", () => {
  it("is true for an empty pattern and for * alone", () => {
    expect(isEveryElement("  ")).toBe(true);
    expect(isEveryElement(" * ")).toBe(true);
    expect(isEveryElement("0")).toBe(false);
  });
});
