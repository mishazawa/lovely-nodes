import { describe, expect, it } from "vitest";
import { followLayoutEvents, setPosition } from "./layout.js";

describe("followLayoutEvents", () => {
  it("re-keys a renamed node and its descendants", () => {
    const layout = { "/a": { x: 1, y: 2 }, "/a/inner": { x: 3, y: 4 }, "/b": { x: 5, y: 6 } };
    const next = followLayoutEvents(layout, [
      {
        type: "node:renamed",
        renames: [
          { from: "/a", to: "/c" },
          { from: "/a/inner", to: "/c/inner" },
        ],
      },
    ]);
    expect(next).toEqual({ "/c": { x: 1, y: 2 }, "/c/inner": { x: 3, y: 4 }, "/b": { x: 5, y: 6 } });
  });

  it("handles a swap through renames in one batch", () => {
    const layout = { "/a": { x: 1, y: 1 }, "/b": { x: 2, y: 2 } };
    const next = followLayoutEvents(layout, [
      { type: "node:renamed", renames: [{ from: "/a", to: "/tmp" }] },
      { type: "node:renamed", renames: [{ from: "/b", to: "/a" }] },
      { type: "node:renamed", renames: [{ from: "/tmp", to: "/b" }] },
    ]);
    expect(next).toEqual({ "/a": { x: 2, y: 2 }, "/b": { x: 1, y: 1 } });
  });

  it("keeps the position of a deleted node so undo restores it", () => {
    const layout = { "/a": { x: 1, y: 2 } };
    const afterDelete = followLayoutEvents(layout, [{ type: "node:deleted", path: "/a" }]);
    const afterUndo = followLayoutEvents(afterDelete, [{ type: "node:created", path: "/a", nodeType: "test::source::v1" }]);
    expect(afterUndo["/a"]).toEqual({ x: 1, y: 2 });
  });

  it("returns the same object when nothing moves, and never mutates", () => {
    const layout = Object.freeze({ "/a": { x: 1, y: 2 } });
    expect(followLayoutEvents(layout, [{ type: "graph:replaced" }])).toBe(layout);
    followLayoutEvents(layout, [{ type: "node:renamed", renames: [{ from: "/a", to: "/b" }] }]);
    expect(layout).toEqual({ "/a": { x: 1, y: 2 } });
  });
});

describe("setPosition", () => {
  it("returns a new layout with the position set", () => {
    const layout = { "/a": { x: 1, y: 2 } };
    expect(setPosition(layout, "/b", { x: 3, y: 4 })).toEqual({ "/a": { x: 1, y: 2 }, "/b": { x: 3, y: 4 } });
    expect(layout).toEqual({ "/a": { x: 1, y: 2 } });
  });
});
