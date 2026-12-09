import { describe, expect, it } from "vitest";
import { cubeFixture, emptyGeometry, geometryFromArrays } from "../geometry/index.js";
import { templateLines } from "./templateLines.js";

describe("templateLines", () => {
  it("is empty for no geometry or geometry with no edges", () => {
    expect(templateLines([])).toHaveLength(0);
    expect(templateLines([emptyGeometry(), geometryFromArrays({ points: [[0, 0, 0]] })])).toHaveLength(0);
  });

  it("gives every edge once, as two ends", () => {
    const triangle = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], polygons: [[0, 1, 2]] });
    expect(Array.from(templateLines([triangle]))).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0]);
    // A cube's twelve edges, not each polygon's four.
    expect(templateLines([cubeFixture()])).toHaveLength(12 * 6);
  });

  it("joins the edges of several geometries, open polylines included", () => {
    const line = geometryFromArrays({ points: [[0, 0, 5], [0, 0, 6]], polygons: [[0, 1]], open: [0] });
    const lines = templateLines([cubeFixture(), line]);
    expect(lines).toHaveLength(13 * 6);
    expect(Array.from(lines.subarray(12 * 6))).toEqual([0, 0, 5, 0, 0, 6]);
  });
});
