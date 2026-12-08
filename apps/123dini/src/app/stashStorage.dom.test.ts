import { describe, expect, it } from "vitest";
import { createAttribute, cubeFixture, withAttribute, withGroup } from "../geometry/index.js";
import { openStashStorage } from "./stashStorage.js";
import { STASH_FORMAT } from "./storedStash.js";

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
    const { stash, dropped } = await second.load();
    second.close();
    indexedDB.deleteDatabase(name);

    expect([...stash.keys()]).toEqual(["box"]);
    expect(dropped).toEqual([]);
    const loaded = stash.get("box");
    expect(loaded?.points.count).toBe(geometry.points.count);
    expect(loaded?.points.attributes.get("P")).toEqual(geometry.points.attributes.get("P"));
    expect(loaded?.points.attributes.get("id")).toEqual(geometry.points.attributes.get("id"));
    expect(loaded?.points.groups.get("tip")).toEqual(group);
    expect(loaded?.vertexPoint).toEqual(geometry.vertexPoint);
    expect(loaded?.primStart).toEqual(geometry.primStart);
  });

  it("drops and deletes entries of another format, or stored before the format number", async () => {
    const name = `stash-test-${Math.random()}`;
    const cube = cubeFixture();
    const first = await openStashStorage(name);
    await first.apply({ put: [["box", cube]], remove: [] });
    first.close();

    // Written as an older or newer app would: a bare geometry, and another format number.
    const raw = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = raw.transaction("stash", "readwrite");
      transaction.objectStore("stash").put(cube, "bare");
      transaction.objectStore("stash").put({ format: STASH_FORMAT + 1, geometry: cube }, "newer");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    raw.close();

    const second = await openStashStorage(name);
    const loaded = await second.load();
    second.close();
    const third = await openStashStorage(name);
    const again = await third.load();
    third.close();
    indexedDB.deleteDatabase(name);

    expect([...loaded.stash.keys()]).toEqual(["box"]);
    expect(loaded.stash.get("box")?.points.count).toBe(cube.points.count);
    expect([...loaded.dropped].sort()).toEqual(["bare", "newer"]);
    expect([...again.stash.keys()]).toEqual(["box"]);
    expect(again.dropped).toEqual([]);
  });
});
