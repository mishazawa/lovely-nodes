import { describe, expect, it } from "vitest";
import { createAttribute, cubeFixture, withAttribute, withGroup } from "../geometry/index.js";
import { openStashStorage } from "./stashStorage.js";

describe("openStashStorage", () => {
  it("keeps geometry with its attributes and groups across a reopen", async () => {
    const name = `stash-test-${Math.random()}`;
    const cube = cubeFixture();
    const group = new Uint8Array(cube.points.count);
    group[2] = 1;
    const geometry = withGroup(withAttribute(cube, "point", "id", createAttribute("int", cube.points.count, 7)), "point", "tip", group);

    const first = await openStashStorage(name);
    await first.apply({ put: [["box", geometry], ["gone", cube]], remove: [] });
    await first.apply({ put: [], remove: ["gone"] });
    first.close();

    const second = await openStashStorage(name);
    const stash = await second.load();
    second.close();
    indexedDB.deleteDatabase(name);

    expect([...stash.keys()]).toEqual(["box"]);
    const loaded = stash.get("box");
    expect(loaded?.points.count).toBe(geometry.points.count);
    expect(loaded?.points.attributes.get("P")).toEqual(geometry.points.attributes.get("P"));
    expect(loaded?.points.attributes.get("id")).toEqual(geometry.points.attributes.get("id"));
    expect(loaded?.points.groups.get("tip")).toEqual(group);
    expect(loaded?.vertexPoint).toEqual(geometry.vertexPoint);
    expect(loaded?.primStart).toEqual(geometry.primStart);
  });
});
