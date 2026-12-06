import { createStore, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { chainBridge } from "./chain-bridge.js";
import { deleteSelectionCommands } from "./delete-selection.js";
import { createEditorHistory } from "./editor-history.js";
import { deletedPositions, restorePositions } from "./history.js";
import type { Layout } from "./layout.js";
import { selectNode, selectNodes } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";

/*
 *   /a → /b → /c → /d (display)
 *              ↘ /x            (only in `branched`)
 */
const chain = graphOf(
  { "/a": node("source"), "/b": node("filter"), "/c": node("filter"), "/d": node("filter", { display: true }) },
  [wire("/a", "/b"), wire("/b", "/c"), wire("/c", "/d")],
);

function connect(from: string, to: string, input = 0): Command {
  return { type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input } };
}

function remove(path: string): Command {
  return { type: "node/delete", path };
}

function dispatched(start: Graph, commands: readonly Command[]): Graph {
  const store = createStore({ graph: start, types });
  const result = store.dispatch(commands);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return store.getGraph();
}

describe("deleteSelectionCommands", () => {
  it("reconnects around one node in the middle of a chain", () => {
    const commands = deleteSelectionCommands(chain, selectNode("/c"));
    expect(commands).toEqual([connect("/b", "/d"), remove("/c")]);
    expect(dispatched(chain, commands ?? []).wires).toEqual([wire("/a", "/b"), wire("/b", "/d")]);
  });

  it("reconnects around an unbroken chain of selected nodes, in any selection order", () => {
    const commands = deleteSelectionCommands(chain, selectNodes(["/c", "/b"]));
    expect(commands).toEqual([connect("/a", "/d"), remove("/c"), remove("/b")]);
    expect(dispatched(chain, commands ?? []).wires).toEqual([wire("/a", "/d")]);
  });

  it("just removes a branch: the bottom feeds two consumers", () => {
    const branched = graphOf({ ...chain.nodes, "/x": node("filter") }, [...chain.wires, wire("/b", "/x")]);
    expect(deleteSelectionCommands(branched, selectNode("/b"))).toEqual([remove("/b")]);
    expect(deleteSelectionCommands(branched, selectNodes(["/a", "/b"]))).toEqual([remove("/a"), remove("/b")]);
  });

  it("just removes nodes with no wire in, no consumer, or more than one wire in", () => {
    expect(deleteSelectionCommands(chain, selectNodes(["/a", "/b"]))).toEqual([remove("/a"), remove("/b")]);
    expect(deleteSelectionCommands(chain, selectNode("/d"))).toEqual([remove("/d")]);
    const overlay = graphOf({ "/s": node("source"), "/t": node("source"), "/o": node("overlay"), "/f": node("filter") }, [
      wire("/s", "/o", 0),
      wire("/t", "/o", 1),
      wire("/o", "/f"),
    ]);
    expect(deleteSelectionCommands(overlay, selectNode("/o"))).toEqual([remove("/o")]);
  });

  it("just removes nodes that are not one chain", () => {
    const longer = graphOf({ ...chain.nodes, "/e": node("filter") }, [...chain.wires, wire("/d", "/e")]);
    expect(chainBridge(longer, ["/b", "/d"])).toBeNull();
    expect(deleteSelectionCommands(longer, selectNodes(["/b", "/d"]))).toEqual([remove("/b"), remove("/d")]);
  });

  it("keeps a multi-input's order when the chain fed it", () => {
    const merged = graphOf({ "/x": node("source"), "/y": node("source"), "/f": node("filter"), "/m": node("merge") }, [
      wire("/x", "/f"),
      wire("/f", "/m", 0),
      wire("/y", "/m", 1),
    ]);
    const commands = deleteSelectionCommands(merged, selectNode("/f"));
    expect(commands).toEqual([connect("/x", "/m", 0), remove("/f")]);
    expect(dispatched(merged, commands ?? []).wires).toEqual([wire("/x", "/m", 0), wire("/y", "/m", 1)]);
  });

  it("is one history entry: one undo restores every node, wire and position", () => {
    const layout: Layout = { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 60 }, "/c": { x: 0, y: 120 }, "/d": { x: 0, y: 180 } };
    const store = createStore({ graph: chain, types });
    const history = createEditorHistory(store);
    let restored: Layout = {};
    history.subscribe((change) => {
      if (change.kind === "undo") restored = restorePositions(restored, change.positions);
    });
    const commands = deleteSelectionCommands(chain, selectNodes(["/b", "/c"])) ?? [];
    expect(history.dispatch(commands, deletedPositions(layout, commands)).ok).toBe(true);
    expect(Object.keys(store.getGraph().nodes).sort()).toEqual(["/a", "/d"]);
    expect(history.undo()).toBe(true);
    expect(store.getGraph()).toEqual(chain);
    expect(restored).toEqual({ "/b": { x: 0, y: 60 }, "/c": { x: 0, y: 120 } });
    expect(history.canUndo()).toBe(false);
  });

  it("returns null when nothing selected is in the graph", () => {
    expect(deleteSelectionCommands(chain, selectNode("/gone"))).toBeNull();
  });
});
