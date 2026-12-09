import { describe, expect, it } from "vitest";
import { groundGrid } from "./groundGrid.js";

describe("groundGrid", () => {
  it("lists the lines each way without the axes, and each axis apart", () => {
    const grid = groundGrid(2, 1);
    // Four lines each way (±1, ±2), two ends of three numbers each.
    expect(grid.lines).toHaveLength(8 * 6);
    expect(Array.from(grid.xAxis)).toEqual([-2, 0, 0, 2, 0, 0]);
    expect(Array.from(grid.yAxis)).toEqual([0, -2, 0, 0, 2, 0]);
    expect(Array.from(grid.zAxis)).toEqual([0, 0, -2, 0, 0, 2]);
  });
});
