import { describe, expect, it } from "vitest";
import { cubeFixture, quadFixture } from "../geometry/index.js";
import { hasChanges, stashChanges } from "./stashChanges.js";

describe("stashChanges", () => {
  it("finds nothing when the stash is the same", () => {
    const quad = quadFixture();
    const stash = new Map([["a", quad]]);
    const changes = stashChanges(stash, new Map(stash));
    expect(changes).toEqual({ put: [], remove: [] });
    expect(hasChanges(changes)).toBe(false);
  });

  it("puts new and replaced entries and removes dropped ones", () => {
    const quad = quadFixture();
    const cube = cubeFixture();
    const before = new Map([["kept", quad], ["replaced", quad], ["dropped", quad]]);
    const after = new Map([["kept", quad], ["replaced", cube], ["added", cube]]);
    const changes = stashChanges(before, after);
    expect(changes.put).toEqual([["replaced", cube], ["added", cube]]);
    expect(changes.put[0]?.[1]).toBe(cube);
    expect(changes.remove).toEqual(["dropped"]);
    expect(hasChanges(changes)).toBe(true);
  });
});
