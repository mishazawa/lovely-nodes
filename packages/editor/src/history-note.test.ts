import type { Command } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { HistoryChange } from "./editor-history.js";
import type { LayoutChange } from "./history.js";
import { historyNote, touchedNetworks } from "./history-note.js";

function change(kind: HistoryChange["kind"], graph: readonly Command[] | null, layout: LayoutChange | null = null): HistoryChange {
  return { kind, positions: {}, entry: { graph, layout } };
}

const deleteHflip: Command[] = [
  { type: "wire/disconnect", to: { node: "/out", input: 0 } },
  { type: "node/delete", path: "/hflip1" },
];

describe("historyNote", () => {
  it("names an undo whose changes are all in another network", () => {
    expect(historyNote(change("undo", deleteHflip), "/grade")).toBe("Undo: delete hflip1 in /");
    expect(historyNote(change("redo", deleteHflip), "/grade")).toBe("Redo: delete hflip1 in /");
  });

  it("says nothing when the change touched the current network", () => {
    expect(historyNote(change("undo", deleteHflip), "/")).toBeNull();
  });

  it("says nothing for records and clears", () => {
    expect(historyNote({ kind: "record", positions: {}, entry: null }, "/grade")).toBeNull();
    expect(historyNote({ kind: "clear", positions: {}, entry: null }, "/grade")).toBeNull();
  });

  it("describes parm, flag, rename, wiring and layout-only entries", () => {
    expect(historyNote(change("undo", [{ type: "parm/set", path: "/grade/eq1", parm: "contrast", value: 1 }]), "/")).toBe(
      "Undo: set contrast on eq1 in /grade",
    );
    expect(historyNote(change("undo", [{ type: "flag/set", path: "/eq1", flag: "bypass", value: true }]), "/grade")).toBe(
      "Undo: set bypass on eq1 in /",
    );
    expect(historyNote(change("undo", [{ type: "node/rename", path: "/eq1", name: "eq2" }]), "/grade")).toBe(
      "Undo: rename eq1 to eq2 in /",
    );
    expect(
      historyNote(change("redo", [{ type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } }]), "/grade"),
    ).toBe("Redo: rewire b in /");
    const moved = { before: { "/a": { x: 0, y: 0 } }, after: { "/a": { x: 5, y: 5 } } };
    expect(historyNote(change("undo", null, moved), "/grade")).toBe("Undo: move a in /");
  });

  it("names a deleted subnet, not its children, whatever the order", () => {
    const deletes: Command[] = [
      { type: "node/delete", path: "/net/in1" },
      { type: "node/delete", path: "/net" },
    ];
    expect(historyNote(change("undo", deletes), "/other")).toBe("Undo: delete net in /");
  });

  it("lists two names and counts the rest", () => {
    const deletes: Command[] = ["/a", "/b", "/c", "/d"].map((path) => ({ type: "node/delete", path }));
    expect(historyNote(change("undo", deletes), "/net")).toBe("Undo: delete a, b and 2 more in /");
  });

  it("names a new subnet, not its boundary nodes", () => {
    const created: Command[] = [
      { type: "node/create", nodeType: "core::subnet::v1", parent: "/", name: "subnet1" },
      { type: "node/create", nodeType: "core::subnet_output::v1", parent: "/subnet1", name: "subnet_output1" },
      { type: "node/create", nodeType: "core::subnet_input::v1", parent: "/subnet1", name: "subnet_input1" },
    ];
    expect(historyNote(change("undo", created), "/other")).toBe("Undo: create subnet1 in /");
  });

  it("calls collapse and extract by name", () => {
    const collapse: Command[] = [
      { type: "node/create", nodeType: "core::subnet::v1", parent: "/", name: "subnet1" },
      { type: "node/reparent", path: "/a", parent: "/subnet1" },
    ];
    expect(historyNote(change("redo", collapse), "/other")).toBe("Redo: collapse into subnet1 in /");
    const extract: Command[] = [
      { type: "node/reparent", path: "/net/a", parent: "/", name: "a" },
      { type: "node/delete", path: "/net" },
    ];
    expect(historyNote(change("undo", extract), "/other")).toBe("Undo: extract net in /");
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
