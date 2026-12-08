import { createStore, type CommandError, type Store, type StoreEvent } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import type { Point } from "./geometry.js";
import type { Intent } from "./intents.js";
import type { Refusal } from "./refusal.js";
import { LADDER_RUNG_HEIGHT, moveLadder, openLadder, type Ladder } from "./parm-ladder.js";
import type { ParmPress } from "./parm-press.js";
import { cacheGraph, knobsGraph, parmTypes } from "./test/parm-fixtures.js";

function setup() {
  const store = createStore({ graph: knobsGraph(), types: parmTypes });
  const editorStore = createEditorStore({ store, types: parmTypes });
  const seen: EditorNotification[] = [];
  editorStore.subscribe((notification) => seen.push(notification));
  // The events of every transaction core applied, own or foreign.
  const sent: (readonly StoreEvent[])[] = [];
  store.subscribe((batch) => {
    if (batch.source === "dispatch") sent.push(batch.events);
  });
  const run = (intent: Intent) => editorStore.dispatch(intent);
  return {
    store,
    editorStore,
    seen,
    sent,
    run,
    parm: (name: string) => store.getGraph().nodes["/knobs"]?.parms[name],
    start: (parm = "gain") => run({ type: "parm/drag-start", path: "/knobs", parm }),
    step: (input: string) => run({ type: "parm/drag-step", input }),
    end: () => run({ type: "parm/drag-end" }),
    cancel: () => run({ type: "gesture/cancel" }),
  };
}

describe("slider drags in the editor store", () => {
  it("a drag of five steps sets the parm live and is one entry; undo returns the value from before the drag", () => {
    const t = setup();
    expect(t.start().ok).toBe(true);
    expect(t.editorStore.getGesture()?.drag).toEqual({ kind: "parm", path: "/knobs", parms: ["gain"] });
    for (const input of ["0.6", "0.7", "0.8", "0.9", "1"]) t.step(input);
    expect(t.parm("gain")).toBe(1);
    expect(t.sent).toHaveLength(5);
    expect(t.seen.at(-1)?.gesture).not.toBeNull();
    expect(t.editorStore.canUndo()).toBe(false);
    t.end();
    expect(t.editorStore.getGesture()).toBeNull();
    expect(t.seen.at(-1)?.gesture).toBeNull();
    expect(t.editorStore.undo()).toBe(true);
    expect(t.parm("gain")).toBe(0.5);
    expect(t.editorStore.canUndo()).toBe(false);
    expect(t.editorStore.redo()).toBe(true);
    expect(t.parm("gain")).toBe(1);
  });

  it("cancel puts the value back and leaves no entry", () => {
    const t = setup();
    t.run({ type: "parm/edit", path: "/knobs", parm: "title", input: "before" });
    t.start();
    t.step("0.6");
    t.step("0.7");
    expect(t.cancel().ok).toBe(true);
    expect(t.parm("gain")).toBe(0.5);
    expect(t.editorStore.getGesture()).toBeNull();
    expect(t.seen.at(-1)?.gesture).toBeNull();
    // Steps after the cancel belong to no drag.
    t.step("0.8");
    t.end();
    expect(t.parm("gain")).toBe(0.5);
    // The only entry left is the edit made before the drag.
    expect(t.editorStore.undo()).toBe(true);
    expect(t.parm("title")).toBe("hello");
    expect(t.editorStore.canUndo()).toBe(false);
  });

  it("a drag that never changed the value leaves no entry; one ended back on it is one entry back to that value", () => {
    const still = setup();
    still.start();
    still.end();
    expect(still.editorStore.canUndo()).toBe(false);
    expect(still.sent).toHaveLength(0);

    const back = setup();
    back.start();
    back.step("0.9");
    back.step("0.5");
    back.end();
    expect(back.parm("gain")).toBe(0.5);
    expect(back.editorStore.canUndo()).toBe(true);
    expect(back.editorStore.undo()).toBe(true);
    expect(back.parm("gain")).toBe(0.5);
    expect(back.editorStore.canUndo()).toBe(false);
  });

  it("the next drag is an entry of its own", () => {
    const t = setup();
    t.start();
    t.step("0.6");
    t.end();
    t.start();
    t.step("0.8");
    t.end();
    expect(t.editorStore.undo()).toBe(true);
    expect(t.parm("gain")).toBe(0.6);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.parm("gain")).toBe(0.5);
  });

  it("rounds an int parm's steps like its field", () => {
    const t = setup();
    t.start("count");
    t.step("5.4");
    t.end();
    expect(t.parm("count")).toBe(5);
  });

  it("refuses a start on a parm the node does not have, with a message", () => {
    const t = setup();
    const result = t.start("nope");
    expect(result.ok).toBe(false);
    expect(result.message).toBe("/knobs has no parm nope");
    expect(t.editorStore.getGesture()).toBeNull();
  });

  it("a step or end without a parm drag does nothing", () => {
    const t = setup();
    expect(t.step("0.9")).toEqual({ ok: true, message: null });
    expect(t.end()).toEqual({ ok: true, message: null });
    expect(t.parm("gain")).toBe(0.5);
    expect(t.seen).toHaveLength(0);
  });
});

describe("the parm drag owns the editor", () => {
  it("a network intent during a parm drag is refused; navigation is not", () => {
    const t = setup();
    t.start();
    t.step("0.7");
    expect(t.run({ type: "selection/all" }).ok).toBe(false);
    expect(t.run({ type: "parm/edit", path: "/knobs", parm: "title", input: "x" }).ok).toBe(false);
    expect(t.run({ type: "pointer/down", point: { x: 0, y: 0 }, modifiers: { shift: false, alt: false, cmd: false } }).ok).toBe(false);
    expect(t.start("count").ok).toBe(false);
    expect(t.editorStore.undo()).toBe(false);
    expect(t.run({ type: "view/pan", by: { x: 5, y: 0 } }).ok).toBe(true);
    // The network view's pointer moves and releases do not reach a parm drag.
    expect(t.run({ type: "pointer/move", point: { x: 0, y: 0 }, modifiers: { shift: false, alt: false, cmd: false } })).toEqual({
      ok: true,
      message: null,
    });
    expect(t.editorStore.getGesture()?.drag.kind).toBe("parm");
    t.end();
    expect(t.parm("title")).toBe("hello");
    expect(t.editorStore.undo()).toBe(true);
    expect(t.parm("gain")).toBe(0.5);
    expect(t.editorStore.canUndo()).toBe(false);
  });

  it("a parm drag is refused while a pointer gesture runs", () => {
    const t = setup();
    const at = t.editorStore.getState().layout["/knobs"] ?? { x: 0, y: 0 };
    const none = { shift: false, alt: false, cmd: false };
    t.run({ type: "pointer/down", point: { x: at.x + 60, y: at.y + 15 }, modifiers: none });
    expect(t.editorStore.getGesture()?.drag.kind).toBe("nodes");
    expect(t.start().ok).toBe(false);
    expect(t.step("0.9").ok).toBe(false);
    expect(t.parm("gain")).toBe(0.5);
  });

  it("a foreign change completes the drag as it is: one entry for the steps made", () => {
    const t = setup();
    t.start();
    t.step("0.7");
    t.store.dispatch([{ type: "parm/set", path: "/knobs", parm: "title", value: "foreign" }]);
    expect(t.editorStore.getGesture()).toBeNull();
    expect(t.seen.at(-1)?.gesture).toBeNull();
    // Steps after it belong to no drag.
    t.step("0.9");
    expect(t.parm("gain")).toBe(0.7);
    expect(t.editorStore.undo()).toBe(true);
    expect(t.parm("gain")).toBe(0.5);
    expect(t.parm("title")).toBe("foreign");
    expect(t.editorStore.canUndo()).toBe(false);
  });
});

describe("ladder drags in the editor store", () => {
  const press: Point = { x: 100, y: 100 };

  /** The ladder model fed by pointer moves, sending a step for every changed value, as the panel does. */
  function ladderOn(t: ReturnType<typeof setup>, parm: "gain" | "count") {
    let ladder: Ladder = openLadder(parm === "gain" ? "float" : "int", parm === "gain" ? 0.5 : 3, press);
    t.start(parm);
    return {
      move(point: Point): void {
        const next = moveLadder(ladder, point);
        if (next.value !== ladder.value) t.step(String(next.value));
        ladder = next;
      },
      value: () => ladder.value,
    };
  }

  /** On the rung 0.1 of a float ladder opened at `press`, `steps` steps right of `press`. */
  function onTenths(steps: number): Point {
    return { x: press.x + steps * 10, y: press.y + LADDER_RUNG_HEIGHT };
  }

  it("sets every changed value, and the drag undoes in one step to the value before the press", () => {
    const t = setup();
    const ladder = ladderOn(t, "gain");
    for (const x of [10, 20, 30]) ladder.move({ x: press.x + x, y: press.y });
    expect(t.parm("gain")).toBe(3.5);
    ladder.move(onTenths(0)); // onto 0.1: same value, nothing sent
    ladder.move(onTenths(-2));
    expect(t.parm("gain")).toBe(3.3);
    expect(t.sent).toHaveLength(4);
    expect(t.sent.flat().every((event) => event.type === "parm:changed")).toBe(true);
    t.end();
    expect(t.editorStore.undo()).toBe(true);
    expect(t.parm("gain")).toBe(0.5);
    expect(t.editorStore.canUndo()).toBe(false);
    expect(t.editorStore.redo()).toBe(true);
    expect(t.parm("gain")).toBe(3.3);
  });

  it("Esc restores the value and adds no entry", () => {
    const t = setup();
    const ladder = ladderOn(t, "gain");
    ladder.move({ x: press.x + 20, y: press.y });
    ladder.move(onTenths(2));
    ladder.move(onTenths(5));
    expect(t.parm("gain")).toBe(2.8);
    t.cancel();
    expect(t.parm("gain")).toBe(0.5);
    expect(t.editorStore.canUndo()).toBe(false);
  });

  it("keeps an int parm an integer", () => {
    const t = setup();
    const ladder = ladderOn(t, "count");
    ladder.move({ x: press.x - 20, y: press.y - LADDER_RUNG_HEIGHT }); // onto 10
    ladder.move({ x: press.x, y: press.y - LADDER_RUNG_HEIGHT });
    t.end();
    expect(t.parm("count")).toBe(23);
  });

  it("a press without a move leaves no entry", () => {
    const t = setup();
    ladderOn(t, "gain");
    t.end();
    expect(t.sent).toHaveLength(0);
    expect(t.editorStore.canUndo()).toBe(false);
  });
});

describe("refusals of a slider drag reach onRefused", () => {
  const blocked: CommandError = { type: "path-not-found", path: "/knobs" };

  /** Core's store whose dispatches core refuses while `refusing.on` is true. */
  function refusingSetup() {
    const core = createStore({ graph: knobsGraph(), types: parmTypes });
    const refusing = { on: false };
    const store: Store = {
      ...core,
      dispatch: (commands) => (refusing.on ? { ok: false, error: blocked } : core.dispatch(commands)),
    };
    const refusals: Refusal[] = [];
    const editorStore = createEditorStore({ store, types: parmTypes, onRefused: (refusal) => refusals.push(refusal) });
    const run = (intent: Intent) => editorStore.dispatch(intent);
    return { editorStore, refusing, refusals, run, gain: () => core.getGraph().nodes["/knobs"]?.parms["gain"] };
  }

  it("a refused parm/set is reported as the step's, once, and the drag goes on", () => {
    const t = refusingSetup();
    t.run({ type: "parm/drag-start", path: "/knobs", parm: "gain" });
    t.refusing.on = true;
    const result = t.run({ type: "parm/drag-step", input: "0.9" });
    expect(result.ok).toBe(false);
    expect(t.refusals).toEqual([{ action: "parm/drag-step", message: result.message, error: blocked }]);
    expect(t.editorStore.getGesture()).not.toBeNull();
    t.refusing.on = false;
    t.run({ type: "parm/drag-step", input: "0.7" });
    expect(t.gain()).toBe(0.7);
  });

  it("a cancel whose undo core refuses is reported as gesture/cancel", () => {
    const t = refusingSetup();
    t.run({ type: "parm/drag-start", path: "/knobs", parm: "gain" });
    t.run({ type: "parm/drag-step", input: "0.9" });
    t.refusing.on = true;
    const result = t.run({ type: "gesture/cancel" });
    expect(result.ok).toBe(false);
    expect(t.refusals).toEqual([{ action: "gesture/cancel", message: result.message, error: blocked }]);
    expect(t.editorStore.getGesture()).toBeNull();
  });

  it("an intent refused before core (a parm the node lacks) is not reported", () => {
    const t = refusingSetup();
    expect(t.run({ type: "parm/drag-start", path: "/knobs", parm: "nope" }).ok).toBe(false);
    expect(t.refusals).toEqual([]);
  });
});

describe("button parms in the editor store", () => {
  function pressSetup() {
    const store = createStore({ graph: cacheGraph(), types: parmTypes });
    const presses: ParmPress[] = [];
    const editorStore = createEditorStore({ store, types: parmTypes, onParmPress: (press) => presses.push(press) });
    const seen: EditorNotification[] = [];
    editorStore.subscribe((notification) => seen.push(notification));
    return { store, editorStore, presses, seen };
  }

  it("a press tells the host which button on which node, and changes no graph, state or history", () => {
    const t = pressSetup();
    const graph = t.store.getGraph();
    const state = t.editorStore.getState();
    expect(t.editorStore.dispatch({ type: "parm/press", path: "/cache1", parm: "save" })).toEqual({ ok: true, message: null });
    expect(t.presses).toEqual([{ path: "/cache1", parm: "save" }]);
    expect(t.store.getGraph()).toBe(graph);
    expect(t.editorStore.getState()).toBe(state);
    expect(t.editorStore.canUndo()).toBe(false);
    expect(t.seen).toEqual([]);
  });

  it("refuses a press of a parm that is not a button, of a missing node, and while a gesture runs", () => {
    const t = pressSetup();
    expect(t.editorStore.dispatch({ type: "parm/press", path: "/cache1", parm: "file" })).toEqual({ ok: false, message: "/cache1 has no button file" });
    expect(t.editorStore.dispatch({ type: "parm/press", path: "/gone", parm: "save" })).toEqual({ ok: false, message: "No node at /gone" });
    const modifiers = { shift: false, alt: false, cmd: false };
    // A drag from empty space is a selection box.
    t.editorStore.dispatch({ type: "pointer/down", point: { x: 5000, y: 5000 }, modifiers });
    t.editorStore.dispatch({ type: "pointer/move", point: { x: 5100, y: 5100 }, modifiers });
    expect(t.editorStore.getGesture()).not.toBeNull();
    expect(t.editorStore.dispatch({ type: "parm/press", path: "/cache1", parm: "save" }).ok).toBe(false);
    expect(t.presses).toEqual([]);
  });

  it("a press without onParmPress does nothing", () => {
    const store = createStore({ graph: cacheGraph(), types: parmTypes });
    const editorStore = createEditorStore({ store, types: parmTypes });
    expect(editorStore.dispatch({ type: "parm/press", path: "/cache1", parm: "reload" }).ok).toBe(true);
  });

  it("an edit of a button sets nothing", () => {
    const t = pressSetup();
    t.editorStore.dispatch({ type: "parm/edit", path: "/cache1", parm: "save", input: "x" });
    expect(t.store.getGraph().nodes["/cache1"]?.parms).toEqual({ file: "cache.bin" });
  });
});

describe("editor store: the copied parm (#251)", () => {
  it("remembers a copied parm without notifying, and forgets it on null", () => {
    const { editorStore, seen } = setup();
    expect(editorStore.getCopiedParm()).toBeNull();
    editorStore.copyParm({ node: "/knobs", parm: "gain" });
    expect(editorStore.getCopiedParm()).toEqual({ node: "/knobs", parm: "gain" });
    expect(seen).toEqual([]);
    editorStore.copyParm(null);
    expect(editorStore.getCopiedParm()).toBeNull();
  });

  it("follows a rename of its node, and its undo", () => {
    const { editorStore, run } = setup();
    editorStore.copyParm({ node: "/knobs", parm: "gain" });
    run({ type: "node/rename", path: "/knobs", name: "dial" });
    expect(editorStore.getCopiedParm()).toEqual({ node: "/dial", parm: "gain" });
    editorStore.undo();
    expect(editorStore.getCopiedParm()).toEqual({ node: "/knobs", parm: "gain" });
  });
});
