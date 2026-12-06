import { describe, expect, it } from "vitest";
import { boxAroundNodes, createNote } from "./box-note-edits.js";
import { EMPTY_BOXES_AND_NOTES, itemsIn, type BoxesAndNotes } from "./boxes-notes.js";
import { followBoxesAndNotesEvents } from "./boxes-notes-follow.js";

const layout = { "/a": { x: 0, y: 0 }, "/s": { x: 0, y: 100 }, "/s/x": { x: 0, y: 0 } };

/** /a and /s boxed at the root; /s/x boxed inside /s, with a note there. */
function data(): BoxesAndNotes {
  let next = boxAroundNodes(EMPTY_BOXES_AND_NOTES, "/", ["/a", "/s"], layout, { x: 0, y: 0 }).data;
  next = boxAroundNodes(next, "/s", ["/s/x"], layout, { x: 0, y: 0 }).data;
  return createNote(next, "/s", { x: 500, y: 500 }).data;
}

describe("followBoxesAndNotesEvents", () => {
  it("re-keys a renamed member", () => {
    const next = followBoxesAndNotesEvents(data(), [{ type: "node:renamed", renames: [{ from: "/a", to: "/b" }] }]);
    expect(itemsIn(next, "/").members).toEqual({ "/b": "box1", "/s": "box1" });
  });

  it("moves a renamed subnet's boxes and notes with its network", () => {
    const next = followBoxesAndNotesEvents(data(), [
      { type: "node:renamed", renames: [{ from: "/s", to: "/t" }, { from: "/s/x", to: "/t/x" }] },
    ]);
    expect(Object.keys(next).sort()).toEqual(["/", "/t"]);
    expect(itemsIn(next, "/").members).toEqual({ "/a": "box1", "/t": "box1" });
    expect(itemsIn(next, "/t").members).toEqual({ "/t/x": "box1" });
    expect(Object.keys(itemsIn(next, "/t").notes)).toEqual(["note1"]);
  });

  it("drops the membership of a node reparented into another network", () => {
    const next = followBoxesAndNotesEvents(data(), [{ type: "node:renamed", renames: [{ from: "/a", to: "/s/a" }] }]);
    expect(itemsIn(next, "/").members).toEqual({ "/s": "box1" });
    expect(itemsIn(next, "/s").members).toEqual({ "/s/x": "box1" });
  });

  it("drops a deleted node's membership, and a deleted subnet's network", () => {
    const next = followBoxesAndNotesEvents(data(), [
      { type: "node:deleted", path: "/s/x" },
      { type: "node:deleted", path: "/s" },
    ]);
    expect(Object.keys(next)).toEqual(["/"]);
    expect(itemsIn(next, "/").members).toEqual({ "/a": "box1" });
    expect(itemsIn(next, "/").boxes["box1"]).toBeDefined();
  });

  it("returns the same data for events that touch no box or note", () => {
    const start = data();
    const next = followBoxesAndNotesEvents(start, [
      { type: "node:created", path: "/c", nodeType: "test::source::v1" },
      { type: "node:deleted", path: "/c" },
      { type: "node:renamed", renames: [{ from: "/d", to: "/e" }] },
    ]);
    expect(next).toBe(start);
  });
});
