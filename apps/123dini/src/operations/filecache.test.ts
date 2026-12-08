import { describe, expect, it } from "vitest";
import { cubeFixture, positions } from "../geometry/index.js";
import { fileCache } from "./filecache.js";

const parms = (loadfromcache: boolean, cachename = "frozen") => ({ loadfromcache, cachename });

describe("File Cache", () => {
  it("passes its input through as the same object, so the nodes below stay cache hits", () => {
    const input = cubeFixture();
    const before = Array.from(positions(input).values);
    const result = fileCache.run([input], parms(false));
    expect(result.geometry).toBe(input);
    expect(result.problems).toEqual([]);
    expect(Array.from(positions(input).values)).toEqual(before);
  });

  it("outputs an empty geometry with no input", () => {
    const result = fileCache.run([undefined], parms(false));
    expect(result.geometry.points.count).toBe(0);
    expect(result.problems).toEqual([]);
  });

  it("names the stashed geometry only with Load from Cache on", () => {
    expect(fileCache.stashName?.(parms(false))).toBeUndefined();
    expect(fileCache.stashName?.(parms(true))).toBe("frozen");
    expect(fileCache.stashName?.(parms(true, ""))).toBe("");
  });

  it("declares one optional input and its two parms", () => {
    const { declaration } = fileCache;
    expect(declaration.name).toBe("filecache");
    expect(declaration.inputs).toEqual([{ label: "Geometry to cache", required: false }]);
    expect(declaration.parms.map((parm) => [parm.name, parm.kind, parm.default])).toEqual([
      ["loadfromcache", "toggle", false],
      ["cachename", "string", ""],
    ]);
  });
});
