import { createRegistry, createStore, emptyGraph, type Command, type NodeTypeRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { HistoryChange } from "./editor-history.js";
import { putBackBoxes } from "./history-entry.js";
import { graphOf, node } from "./test/fixtures.js";
import { historyOver } from "./test/history-over.js";
import {
  EMPTY_HISTORY,
  boxesChange,
  canRedo,
  canUndo,
  closeEntry,
  deletedPositions,
  layoutChange,
  mergeEntries,
  openEntry,
  pushEntry,
  restorePositions,
  undone,
  type HistoryEntry,
  type LayoutChange,
} from "./history.js";
import type { Layout } from "./layout.js";

const types: NodeTypeRegistry = createRegistry([
  {
    type: "test::source::v1",
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [{ name: "rate", type: "float", default: 25 }],
  },
]);

const createSource: Command = { type: "node/create", nodeType: "test::source::v1", parent: "/" };

function setRate(path: string, value: number): Command {
  return { type: "parm/set", path, parm: "rate", value };
}

function rename(path: string, name: string): Command {
  return { type: "node/rename", path, name };
}

function move(path: string, from: { x: number; y: number }, to: { x: number; y: number }): LayoutChange {
  return { before: { [path]: from }, after: { [path]: to } };
}

/** A store with one source node and an editor history over it, plus a layout that follows undo and redo. */
function setup() {
  const store = createStore({ graph: emptyGraph(), types });
  store.dispatch([createSource]);
  const history = historyOver(store, types);
  let layout: Layout = { "/source1": { x: 0, y: 0 } };
  const changes: HistoryChange[] = [];
  history.subscribe((change) => {
    changes.push(change);
    layout = restorePositions(layout, change.positions);
  });
  return { store, history, changes, layout: () => layout };
}

function rate(store: ReturnType<typeof createStore>, path = "/source1"): unknown {
  return store.getGraph().nodes[path]?.parms["rate"];
}

describe("editor history: graph entries", () => {
  it("undoes and redoes a transaction as one step", () => {
    const { store, history } = setup();
    const start = store.getGraph();
    expect(history.canUndo()).toBe(false);

    expect(history.dispatch([setRate("/source1", 30), setRate("/source1", 40)]).ok).toBe(true);
    const after = store.getGraph();
    expect(history.canUndo()).toBe(true);

    expect(history.undo()).toBe(true);
    expect(store.getGraph()).toEqual(start);
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(true);

    expect(history.redo()).toBe(true);
    expect(store.getGraph()).toEqual(after);
    expect(history.canRedo()).toBe(false);
  });

  it("returns false and changes nothing when there is nothing to undo or redo", () => {
    const { store, history, changes } = setup();
    const start = store.getGraph();
    expect(history.undo()).toBe(false);
    expect(history.redo()).toBe(false);
    expect(store.getGraph()).toBe(start);
    expect(changes).toEqual([]);
  });

  it("records nothing for a refused transaction", () => {
    const { history } = setup();
    const result = history.dispatch([{ type: "node/delete", path: "/missing" }]);
    expect(result.ok).toBe(false);
    expect(history.canUndo()).toBe(false);
  });

  it("walks a history with a rename in between back and forth to the same graphs", () => {
    const { store, history } = setup();
    const graphs = [store.getGraph()];
    history.dispatch([setRate("/source1", 30)]);
    graphs.push(store.getGraph());
    history.dispatch([rename("/source1", "src")]);
    graphs.push(store.getGraph());
    history.dispatch([setRate("/src", 50)]);
    graphs.push(store.getGraph());

    for (let index = graphs.length - 2; index >= 0; index--) {
      expect(history.undo()).toBe(true);
      expect(store.getGraph()).toEqual(graphs[index]);
    }
    for (let index = 1; index < graphs.length; index++) {
      expect(history.redo()).toBe(true);
      expect(store.getGraph()).toEqual(graphs[index]);
    }
    // Redone entries are undoable again.
    expect(history.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graphs[2]);
  });

  it("redoes a create with the inverse undo returned, so the node comes back as it was", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const history = historyOver(store, types);
    history.dispatch([createSource]);
    history.dispatch([setRate("/source1", 30)]);
    const after = store.getGraph();
    history.undo();
    history.undo();
    expect(store.getGraph()).toEqual(emptyGraph());
    history.redo();
    history.redo();
    expect(store.getGraph()).toEqual(after);
  });

  it("clears redo on a new entry", () => {
    const { store, history } = setup();
    history.dispatch([setRate("/source1", 30)]);
    history.undo();
    expect(history.canRedo()).toBe(true);
    history.dispatch([setRate("/source1", 40)]);
    expect(history.canRedo()).toBe(false);
    expect(history.redo()).toBe(false);
    expect(rate(store)).toBe(40);
  });

  it("keeps the entry when the store refuses its inverse", () => {
    const { store, history } = setup();
    history.dispatch([setRate("/source1", 30)]);
    // Someone dispatches around the history and removes the node.
    store.dispatch([{ type: "node/delete", path: "/source1" }]);
    expect(history.undo()).toBe(false);
    expect(history.canUndo()).toBe(true);
  });

  it("forgets every entry on clear", () => {
    const { history, changes } = setup();
    history.dispatch([setRate("/source1", 30)]);
    history.undo();
    history.clear();
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);
    expect(changes.at(-1)).toEqual({ kind: "clear", positions: {}, entry: null });
  });
});

describe("editor history: layout and combined entries", () => {
  it("undoes and redoes a node move, with no store dispatch", () => {
    const { store, history, layout, changes } = setup();
    const batches: unknown[] = [];
    store.subscribe((batch) => batches.push(batch));

    history.record(move("/source1", { x: 0, y: 0 }, { x: 100, y: 50 }));
    expect(history.undo()).toBe(true);
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    expect(history.redo()).toBe(true);
    expect(layout()["/source1"]).toEqual({ x: 100, y: 50 });

    expect(batches).toEqual([]);
    expect(changes.map((change) => change.kind)).toEqual(["record", "undo", "redo"]);
  });

  it("undoes a graph change and its layout change as one step", () => {
    const { store, history, layout } = setup();
    const start = store.getGraph();
    history.dispatch([setRate("/source1", 30)], move("/source1", { x: 0, y: 0 }, { x: 10, y: 10 }));

    expect(history.undo()).toBe(true);
    expect(store.getGraph()).toEqual(start);
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    expect(history.canUndo()).toBe(false);

    expect(history.redo()).toBe(true);
    expect(rate(store)).toBe(30);
    expect(layout()["/source1"]).toEqual({ x: 10, y: 10 });
  });

  it("keeps graph and layout entries in the order they were made", () => {
    const { store, history, layout } = setup();
    history.record(move("/source1", { x: 0, y: 0 }, { x: 5, y: 5 }));
    history.dispatch([setRate("/source1", 30)]);
    history.record(move("/source1", { x: 5, y: 5 }, { x: 9, y: 9 }));

    history.undo();
    expect(layout()["/source1"]).toEqual({ x: 5, y: 5 });
    expect(rate(store)).toBe(30);
    history.undo();
    expect(rate(store)).toBe(25);
    expect(layout()["/source1"]).toEqual({ x: 5, y: 5 });
    history.undo();
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    expect(history.canUndo()).toBe(false);
  });

  it("puts a deleted node back with its position in one step", () => {
    const { store, history } = setup();
    let layout: Layout = { "/source1": { x: 40, y: 80 } };
    history.subscribe((change) => {
      layout = restorePositions(layout, change.positions);
    });
    const commands: Command[] = [{ type: "node/delete", path: "/source1" }];
    history.dispatch(commands, deletedPositions(layout, commands));
    // The layout lost the entry meanwhile (e.g. pruned or auto-laid out elsewhere).
    layout = {};

    expect(history.undo()).toBe(true);
    expect(store.getGraph().nodes["/source1"]).toBeDefined();
    expect(layout["/source1"]).toEqual({ x: 40, y: 80 });
  });
});

describe("editor history: keyed entries", () => {
  it("merges N steps of an open entry into one undo step", () => {
    const { store, history } = setup();
    history.open("parm:/source1/rate");
    for (const value of [26, 27, 28, 29, 30]) history.dispatch([setRate("/source1", value)]);
    history.close();

    expect(rate(store)).toBe(30);
    expect(history.undo()).toBe(true);
    expect(rate(store)).toBe(25);
    expect(history.canUndo()).toBe(false);
    expect(history.redo()).toBe(true);
    expect(rate(store)).toBe(30);
  });

  it("merges a dragged node's moves to the position before the drag", () => {
    const { history, layout } = setup();
    history.open("move");
    history.record(move("/source1", { x: 0, y: 0 }, { x: 1, y: 1 }));
    history.record(move("/source1", { x: 1, y: 1 }, { x: 2, y: 2 }));
    history.record(move("/source1", { x: 2, y: 2 }, { x: 3, y: 3 }));
    history.close();

    history.undo();
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    history.redo();
    expect(layout()["/source1"]).toEqual({ x: 3, y: 3 });
  });

  it("starts a new entry after close, and for the same key opened again", () => {
    const { store, history } = setup();
    history.open("parm:/source1/rate");
    history.dispatch([setRate("/source1", 30)]);
    history.close();
    history.open("parm:/source1/rate");
    history.dispatch([setRate("/source1", 40)]);
    history.close();
    history.dispatch([setRate("/source1", 50)]);

    history.undo();
    expect(rate(store)).toBe(40);
    history.undo();
    expect(rate(store)).toBe(30);
    history.undo();
    expect(rate(store)).toBe(25);
  });

  it("discard takes back the open entry's steps and leaves no entry", () => {
    const { store, history, changes, layout } = setup();
    history.dispatch([setRate("/source1", 30)]);
    history.open("parm:/source1/rate");
    history.dispatch([setRate("/source1", 40)]);
    history.record(move("/source1", { x: 0, y: 0 }, { x: 5, y: 5 }));
    history.dispatch([setRate("/source1", 50)]);
    expect(history.discard()).toBe(true);
    expect(rate(store)).toBe(30);
    expect(layout()["/source1"]).toEqual({ x: 0, y: 0 });
    expect(changes.at(-1)?.kind).toBe("discard");
    expect(history.getHistory().open).toBeNull();
    expect(history.getHistory().undo).toHaveLength(1);
    history.undo();
    expect(rate(store)).toBe(25);
  });

  it("discard of an entry without steps only closes it", () => {
    const { store, history } = setup();
    history.dispatch([setRate("/source1", 30)]);
    history.open("parm:/source1/rate");
    expect(history.discard()).toBe(true);
    expect(rate(store)).toBe(30);
    expect(history.getHistory()).toEqual({ ...history.getHistory(), open: null });
    expect(history.getHistory().undo).toHaveLength(1);
  });
});

describe("history (pure)", () => {
  const entry = (graph: Command[] | null, layout: LayoutChange | null = null): HistoryEntry => ({ graph, layout });

  it("pushes entries and clears redo", () => {
    const pushed = pushEntry(EMPTY_HISTORY, entry([setRate("/a", 1)]));
    expect(canUndo(pushed)).toBe(true);
    const withRedo = undone(pushed, [setRate("/a", 2)]);
    expect(canRedo(withRedo)).toBe(true);
    expect(withRedo.redo).toEqual([entry([setRate("/a", 2)])]);
    expect(canRedo(pushEntry(withRedo, entry(null)))).toBe(false);
  });

  it("merges only after the first step of an open entry", () => {
    let history = pushEntry(EMPTY_HISTORY, entry([setRate("/a", 0)]));
    history = openEntry(history, "k");
    history = pushEntry(history, entry([setRate("/a", 1)]));
    history = pushEntry(history, entry([setRate("/a", 2)]));
    history = openEntry(history, "k");
    history = pushEntry(history, entry([setRate("/a", 3)]));
    expect(history.undo).toHaveLength(2);
    // The newest inverse runs first.
    expect(history.undo[1]?.graph).toEqual([setRate("/a", 3), setRate("/a", 2), setRate("/a", 1)]);
    history = closeEntry(history);
    history = pushEntry(history, entry([setRate("/a", 4)]));
    expect(history.undo).toHaveLength(3);
  });

  it("opening another key starts a new entry", () => {
    let history = openEntry(EMPTY_HISTORY, "a");
    history = pushEntry(history, entry([setRate("/a", 1)]));
    history = openEntry(history, "b");
    history = pushEntry(history, entry([setRate("/a", 2)]));
    expect(history.undo).toHaveLength(2);
  });

  it("merges layout parts: earliest before, latest after", () => {
    const merged = mergeEntries(
      entry(null, { before: { "/a": { x: 0, y: 0 } }, after: { "/a": { x: 1, y: 1 } } }),
      entry(null, { before: { "/a": { x: 1, y: 1 }, "/b": { x: 5, y: 5 } }, after: { "/a": { x: 2, y: 2 }, "/b": { x: 6, y: 6 } } }),
    );
    expect(merged.layout).toEqual({
      before: { "/a": { x: 0, y: 0 }, "/b": { x: 5, y: 5 } },
      after: { "/a": { x: 2, y: 2 }, "/b": { x: 6, y: 6 } },
    });
  });

  it("merges boxes parts: the older before, the newer after; carries them through undo and redo", () => {
    const a = { "/": { boxes: {}, notes: {}, members: { "/a": "box1" } } };
    const b = { "/": { boxes: {}, notes: {}, members: { "/b": "box1" } } };
    const c = {};
    const older = boxesChange(a, b);
    const newer = boxesChange(b, c);
    if (older === null || newer === null) throw new Error("no change");
    const merged = mergeEntries({ graph: null, layout: null, boxes: older }, { graph: null, layout: null, boxes: newer });
    const graphWithBoth = graphOf({ "/a": node("source"), "/b": node("source") });
    const mergedBoxes = merged.boxes;
    if (mergedBoxes === undefined || mergedBoxes === null) throw new Error("no boxes part");
    expect(putBackBoxes(c, mergedBoxes.before, graphWithBoth)).toEqual(a);
    expect(putBackBoxes(a, mergedBoxes.after, graphWithBoth)).toEqual(c);
    expect(mergeEntries(entry(null), entry(null)).boxes).toBeUndefined();
    const pushed = pushEntry(EMPTY_HISTORY, merged);
    expect(undone(pushed, null).redo[0]?.boxes).toEqual(mergedBoxes);
    expect(boxesChange(a, a)).toBeNull();
    expect(boxesChange(a, b)).toEqual({
      before: { "/": { boxes: {}, notes: {}, members: { "/a": "box1", "/b": null } } },
      after: { "/": { boxes: {}, notes: {}, members: { "/a": null, "/b": "box1" } } },
    });
  });

  it("layoutChange lists the paths that moved, or null when none did", () => {
    const before: Layout = { "/a": { x: 0, y: 0 }, "/b": { x: 1, y: 1 } };
    expect(layoutChange(before, before, ["/a", "/b"])).toBeNull();
    expect(layoutChange(before, { ...before, "/a": { x: 3, y: 0 } }, ["/a"])).toEqual({
      before: { "/a": { x: 0, y: 0 } },
      after: { "/a": { x: 3, y: 0 } },
    });
    // A new node has nothing to put back on undo.
    expect(layoutChange(before, { ...before, "/c": { x: 9, y: 9 } }, ["/c"])).toEqual({
      before: {},
      after: { "/c": { x: 9, y: 9 } },
    });
  });

  it("deletedPositions keeps the deleted nodes and their descendants", () => {
    const layout: Layout = { "/net": { x: 0, y: 0 }, "/net/a": { x: 1, y: 1 }, "/network": { x: 2, y: 2 } };
    expect(deletedPositions(layout, [{ type: "node/delete", path: "/net" }])).toEqual({
      before: { "/net": { x: 0, y: 0 }, "/net/a": { x: 1, y: 1 } },
      after: { "/net": { x: 0, y: 0 }, "/net/a": { x: 1, y: 1 } },
    });
    expect(deletedPositions(layout, [setRate("/net", 1)])).toBeNull();
  });
});
