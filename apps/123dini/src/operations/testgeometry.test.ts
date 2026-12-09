import { describe, expect, it } from "vitest";
import { FIXTURE_NAMES } from "../geometry/index.js";
import { testGeometry } from "./testgeometry.js";

describe("testgeometry", () => {
  it("offers every fixture in its shape menu, grid by default", () => {
    const shape = testGeometry.declaration.parms.find((parm) => parm.name === "shape");
    expect(shape?.menu?.map((item) => item.token)).toEqual([...FIXTURE_NAMES]);
    expect(shape?.default).toBe("grid");
    expect(testGeometry.declaration.inputs).toEqual([]);
  });

  it("outputs the chosen fixture", () => {
    const counts = (shape: string) => {
      const { geometry, problems } = testGeometry.run([], { shape });
      expect(problems).toEqual([]);
      return [geometry.points.count, geometry.vertices.count, geometry.primitives.count];
    };
    expect(counts("quad")).toEqual([4, 4, 1]);
    expect(counts("cube")).toEqual([8, 24, 6]);
    expect(counts("line")).toEqual([5, 0, 0]);
    expect(counts("grid")).toEqual([9, 16, 4]);
  });

  it("falls back to the grid for a token it does not know", () => {
    expect(testGeometry.run([], { shape: "teapot" }).geometry.points.count).toBe(9);
    expect(testGeometry.run([], {}).geometry.points.count).toBe(9);
  });
});
