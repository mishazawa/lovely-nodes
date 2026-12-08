import { createStore, emptyGraph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createEditorStore, type EditorNotification, type Intent } from "./index.js";
import { subnetTypes as types } from "./test/fixtures.js";

/**
 * What an agent sends: intents as JSON text, read with `JSON.parse` and
 * nothing else. `layout/move` puts `/source1` at the origin (a node's
 * position is its top-left corner); the pointer drag then presses inside it
 * and moves it by (40, 20).
 */
const intents = `[
  { "type": "node/add", "nodeType": "test::source::v1", "at": { "x": 0, "y": 0 } },
  { "type": "node/add", "nodeType": "test::filter::v1", "at": { "x": 0, "y": 100 } },
  { "type": "flag/set", "path": "/source1", "flag": "bypass", "value": true },
  { "type": "layout/move", "positions": { "/source1": { "x": 0, "y": 0 }, "/filter1": { "x": 200, "y": 100 } } },
  { "type": "selection/set", "nodes": ["/source1"] },
  { "type": "pointer/down", "point": { "x": 60, "y": 15 }, "modifiers": { "shift": false, "alt": false, "cmd": false } },
  { "type": "selection/all" },
  { "type": "pointer/move", "point": { "x": 100, "y": 35 }, "modifiers": { "shift": false, "alt": false, "cmd": false } },
  { "type": "pointer/up", "point": { "x": 100, "y": 35 }, "modifiers": { "shift": false, "alt": false, "cmd": false } },
  { "type": "node/rename", "path": "/filter1", "name": "grade" }
]`;

/** The parts of a notification an agent reads, as JSON text turned back into data. */
function asJson(notification: EditorNotification): unknown {
  const text = JSON.stringify(notification);
  return JSON.parse(text);
}

describe("driving the editor headless: intents in as JSON, notifications out as JSON", () => {
  it("runs a list of JSON intents with no DOM and reports every change as plain JSON", () => {
    const store = createStore({ graph: emptyGraph(), types });
    const editorStore = createEditorStore({ store, types });
    const out: unknown[] = [];
    editorStore.subscribe((notification) => out.push(asJson(notification)));

    const parsed: unknown = JSON.parse(intents);
    if (!Array.isArray(parsed)) throw new Error("intents are a list");
    const results = parsed.map((intent: Intent) => editorStore.dispatch(intent));

    // The selection/all sent while the drag runs is refused, with a message; everything else goes through.
    expect(results.map((result) => result.ok)).toEqual([true, true, true, true, true, true, false, true, true, true]);
    expect(results[6]?.message).toBe("Finish the drag first (Esc cancels it)");

    // Every notification survives JSON unchanged: the state, the gesture, the graph, the events, the message.
    expect(out).toHaveLength(results.length);
    const summary = out.map((notification) => {
      const { events, gesture, message } = notification as { events: { type: string }[]; gesture: unknown; message: string | null };
      return { events: events.map((event) => event.type), gestureRuns: gesture !== null, message };
    });
    expect(summary).toEqual([
      {
        events: ["node:created", "flag:changed", "layout:changed", "selection:changed", "history:changed"],
        gestureRuns: false,
        message: null,
      },
      {
        // Added after the display node, the filter takes display from it.
        events: ["node:created", "flag:changed", "flag:changed", "wire:connected", "layout:changed", "selection:changed"],
        gestureRuns: false,
        message: null,
      },
      { events: ["flag:changed"], gestureRuns: false, message: null },
      { events: ["layout:changed"], gestureRuns: false, message: null },
      { events: ["selection:changed"], gestureRuns: false, message: null },
      { events: [], gestureRuns: true, message: null },
      { events: [], gestureRuns: true, message: "Finish the drag first (Esc cancels it)" },
      { events: ["layout:changed"], gestureRuns: true, message: null },
      { events: [], gestureRuns: false, message: null },
      { events: ["node:renamed", "layout:changed"], gestureRuns: false, message: null },
    ]);

    const last = out.at(-1) as EditorNotification;
    expect(last.graph.wires).toEqual([{ from: { node: "/source1", output: 0 }, to: { node: "/grade", input: 0 } }]);
    expect(last.graph.nodes["/source1"]?.flags.bypass).toBe(true);
    expect(last.graph.nodes["/grade"]?.flags.display).toBe(true);
    expect(last.state.layout["/source1"]).toEqual({ x: 40, y: 20 });
    expect(last.state.layout["/grade"]).toEqual({ x: 200, y: 100 });
    expect(last.state.selection.nodes).toEqual(["/source1"]);

    // Undo takes back the rename, then the drag: one entry each.
    expect(editorStore.undo()).toBe(true);
    expect(editorStore.undo()).toBe(true);
    expect(editorStore.getState().layout["/source1"]).toEqual({ x: 0, y: 0 });
    expect(store.getGraph().nodes["/filter1"]).toBeDefined();
  });
});
