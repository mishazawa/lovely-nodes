import type { Command } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { HistoryEntry, LayoutChange } from "./history.js";
import { historyNote, touchedNetworks } from "./history-note.js";

function entry(graph: readonly Command[] | null, layout: LayoutChange | null = null): HistoryEntry {
  return { graph, layout };
}

const deleteHflip: Command[] = [
  { type: "wire/disconnect", to: { node: "/out", input: 0 } },
  { type: "node/delete", path: "/hflip1" },
];

describe("historyNote", () => {
  it("names an undo whose changes are all in another network", () => {
    expect(historyNote("undo", entry(deleteHflip), "/grade")).toBe("Undo: delete hflip1 in /");
    expect(historyNote("redo", entry(deleteHflip), "/grade")).toBe("Redo: delete hflip1 in /");
  });

  it("says nothing when the change touched the current network", () => {
    expect(historyNote("undo", entry(deleteHflip), "/")).toBeNull();
  });

  it("describes parm, flag, rename, wiring and layout-only entries", () => {
    expect(historyNote("undo", entry([{ type: "parm/set", path: "/grade/eq1", parm: "contrast", value: 1 }]), "/")).toBe(
      "Undo: set contrast on eq1 in /grade",
    );
    expect(historyNote("undo", entry([{ type: "flag/set", path: "/eq1", flag: "bypass", value: true }]), "/grade")).toBe(
      "Undo: set bypass on eq1 in /",
    );
    expect(historyNote("undo", entry([{ type: "node/rename", path: "/eq1", name: "eq2" }]), "/grade")).toBe(
      "Undo: rename eq1 to eq2 in /",
    );
    expect(
      historyNote("redo", entry([{ type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } }]), "/grade"),
    ).toBe("Redo: rewire b in /");
    const moved = { before: { "/a": { x: 0, y: 0 } }, after: { "/a": { x: 5, y: 5 } } };
    expect(historyNote("undo", entry(null, moved), "/grade")).toBe("Undo: move a in /");
  });

  it("names a deleted subnet, not its children, whatever the order", () => {
    const deletes: Command[] = [
      { type: "node/delete", path: "/net/in1" },
      { type: "node/delete", path: "/net" },
    ];
    expect(historyNote("undo", entry(deletes), "/other")).toBe("Undo: delete net in /");
  });

  it("lists two names and counts the rest", () => {
    const deletes: Command[] = ["/a", "/b", "/c", "/d"].map((path) => ({ type: "node/delete", path }));
    expect(historyNote("undo", entry(deletes), "/net")).toBe("Undo: delete a, b and 2 more in /");
  });

  it("names a new subnet, not its boundary nodes", () => {
    const created: Command[] = [
      { type: "node/create", nodeType: "core::subnet::v1", parent: "/", name: "subnet1" },
      { type: "node/create", nodeType: "core::subnet_output::v1", parent: "/subnet1", name: "subnet_output1" },
      { type: "node/create", nodeType: "core::subnet_input::v1", parent: "/subnet1", name: "subnet_input1" },
    ];
    expect(historyNote("undo", entry(created), "/other")).toBe("Undo: create subnet1 in /");
  });

  it("calls collapse and extract by name", () => {
    const collapse: Command[] = [
      { type: "node/create", nodeType: "core::subnet::v1", parent: "/", name: "subnet1" },
      { type: "node/reparent", path: "/a", parent: "/subnet1" },
    ];
    expect(historyNote("redo", entry(collapse), "/other")).toBe("Redo: collapse into subnet1 in /");
    const extract: Command[] = [
      { type: "node/reparent", path: "/net/a", parent: "/", name: "a" },
      { type: "node/delete", path: "/net" },
    ];
    expect(historyNote("undo", entry(extract), "/other")).toBe("Undo: extract net in /");
  });
});

describe("touchedNetworks", () => {
  it("collects where commands act and where moved nodes live", () => {
    const entry = {
      graph: [{ type: "node/reparent", path: "/net/a", parent: "/" } satisfies Command],
      layout: { before: {}, after: { "/x/y": { x: 0, y: 0 } } },
    };
    expect(touchedNetworks(entry).sort()).toEqual(["/", "/net", "/x"]);
  });
});
