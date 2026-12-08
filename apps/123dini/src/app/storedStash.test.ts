import { describe, expect, it } from "vitest";
import { cubeFixture } from "../geometry/index.js";
import { droppedNotice, readStoredStash, STASH_FORMAT, storedEntry } from "./storedStash.js";

describe("readStoredStash", () => {
  it("keeps entries of this format and drops the rest: another number, none, or not an entry", () => {
    const cube = cubeFixture();
    const read = readStoredStash(
      ["box", "old", "bare", "junk", 7],
      [storedEntry(cube), { format: STASH_FORMAT + 1, geometry: cube }, cube, "text", storedEntry(cube)],
    );
    expect([...read.stash.keys()]).toEqual(["box"]);
    expect(read.stash.get("box")).toBe(cube);
    expect(read.dropped).toEqual(["old", "bare", "junk", "7"]);
  });

  it("stores the format number beside the geometry", () => {
    const cube = cubeFixture();
    expect(storedEntry(cube)).toEqual({ format: STASH_FORMAT, geometry: cube });
  });
});

describe("droppedNotice", () => {
  it("names the dropped entries, and is nothing when none were", () => {
    expect(droppedNotice([])).toBeUndefined();
    expect(droppedNotice(["a", "lock:/b"])).toContain("'a', 'lock:/b'");
  });
});
