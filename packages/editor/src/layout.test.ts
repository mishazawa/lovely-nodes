import { describe, expect, it } from "vitest";
import { applyCommand, applyTransaction } from "@lovely-nodes/core";
import { followLayoutEvents, setPosition } from "./layout.js";
import { graphOf, node } from "./test/fixtures.js";
import { subnet, subnetTypes } from "./test/subnet-fixtures.js";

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

  it("carries a reparented node and its subtree into the new network, and back on undo", () => {
    const graph = graphOf({ "/net": subnet(), "/net/inner": node("source"), "/dest": subnet() });
    const result = applyCommand(graph, { type: "node/reparent", path: "/net", parent: "/dest" }, subnetTypes);
    if (!result.ok) throw new Error("fixture");
    const layout = { "/net": { x: 1, y: 2 }, "/net/inner": { x: 3, y: 4 }, "/dest": { x: 5, y: 6 } };
    const moved = followLayoutEvents(layout, result.events);
    expect(moved).toEqual({ "/dest/net": { x: 1, y: 2 }, "/dest/net/inner": { x: 3, y: 4 }, "/dest": { x: 5, y: 6 } });

    const undo = applyTransaction(result.graph, result.inverse, subnetTypes);
    if (!undo.ok) throw new Error("fixture");
    expect(followLayoutEvents(moved, undo.events)).toEqual(layout);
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
