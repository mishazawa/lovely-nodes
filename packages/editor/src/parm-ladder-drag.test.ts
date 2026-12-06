import { createStore, type Command } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createEditorHistory, type EditorHistory } from "./editor-history.js";
import { LADDER_RUNG_HEIGHT } from "./parm-ladder.js";
import { startParmLadderDrag } from "./parm-ladder-drag.js";
import type { ParmUpdate } from "./parm-slider.js";
import { knobsGraph, parmTypes } from "./test/parm-fixtures.js";

const press = { x: 100, y: 100 };

function setup(mode: ParmUpdate) {
  const store = createStore({ graph: knobsGraph(), types: parmTypes });
  const history = createEditorHistory(store);
  // Every transaction the ladder dispatches through the history.
  const dispatched: (readonly Command[])[] = [];
  const counting: EditorHistory = {
    ...history,
    dispatch: (commands, layout, boxes) => {
      dispatched.push(commands);
      return history.dispatch(commands, layout, boxes);
    },
  };
  const parm = (name: string) => store.getGraph().nodes["/knobs"]?.parms[name];
  const ladder = (name: "gain" | "count" = "gain") =>
    startParmLadderDrag({
      store,
      history: counting,
      types: parmTypes,
      path: "/knobs",
      parm: name,
      mode,
      kind: name === "gain" ? "float" : "int",
      value: name === "gain" ? 0.5 : 3,
      point: press,
    });
  return { history, gain: () => parm("gain"), parm, ladder, dispatched };
}

/** On the rung 0.1 of a float ladder opened at `press`, `steps` steps right of `press`. */
function onTenths(steps: number) {
  return { x: press.x + steps * 10, y: press.y + LADDER_RUNG_HEIGHT };
}

describe("startParmLadderDrag", () => {
  it("live: dispatches every step, and N steps undo in one step to the value before the press", () => {
    const { history, gain, ladder, dispatched } = setup("live");
    const drag = ladder();
    // Steps of the rung 1 round to whole numbers: 0.5 + 1 → 2.
    for (const x of [10, 20, 30]) drag.move({ x: press.x + x, y: press.y });
    expect(gain()).toBe(4);
    drag.move(onTenths(0)); // onto 0.1: same value, nothing dispatched
    drag.move(onTenths(-2));
    expect(gain()).toBe(3.8);
    expect(dispatched).toHaveLength(4);
    expect(dispatched.flat().every((command) => command.type === "parm/set")).toBe(true);
    drag.release();
    expect(history.getHistory().open).toBeNull();
    expect(history.getHistory().undo).toHaveLength(1);
    expect(history.undo()).toBe(true);
    expect(gain()).toBe(0.5);
    expect(history.canUndo()).toBe(false);
    expect(history.redo()).toBe(true);
    expect(gain()).toBe(3.8);
  });

  it("release: dispatches one parm/set, on release, as one entry", () => {
    const { history, gain, ladder, dispatched } = setup("release");
    const drag = ladder();
    for (const x of [10, 20, 30]) drag.move({ x: press.x + x, y: press.y });
    expect(drag.getLadder().value).toBe(4);
    expect(gain()).toBe(0.5);
    expect(dispatched).toHaveLength(0);
    drag.release();
    expect(dispatched).toEqual([[{ type: "parm/set", path: "/knobs", parm: "gain", value: 4 }]]);
    expect(gain()).toBe(4);
    expect(history.undo()).toBe(true);
    expect(gain()).toBe(0.5);
    expect(history.canUndo()).toBe(false);
  });

  it("Esc in live mode restores the value and adds no history entry", () => {
    const { history, gain, parm, ladder } = setup("live");
    history.dispatch([{ type: "parm/set", path: "/knobs", parm: "title", value: "before" }]);
    const drag = ladder();
    drag.move({ x: press.x + 20, y: press.y });
    drag.move(onTenths(2)); // onto 0.1
    drag.move(onTenths(5));
    expect(gain()).toBe(3.3);
    drag.cancel();
    expect(gain()).toBe(0.5);
    expect(history.getHistory().open).toBeNull();
    expect(history.getHistory().undo).toHaveLength(1);
    // A release after the cancel does nothing.
    drag.release();
    expect(gain()).toBe(0.5);
    // The only entry left is the edit made before the ladder.
    expect(history.undo()).toBe(true);
    expect(parm("title")).toBe("hello");
    expect(history.canUndo()).toBe(false);
  });

  it("Esc in release mode dispatches nothing and adds no history entry", () => {
    const { history, gain, ladder, dispatched } = setup("release");
    const drag = ladder();
    drag.move({ x: press.x + 20, y: press.y });
    drag.cancel();
    expect(gain()).toBe(0.5);
    expect(dispatched).toHaveLength(0);
    expect(history.canUndo()).toBe(false);
    expect(history.getHistory().open).toBeNull();
  });

  it("keeps an int parm an integer", () => {
    const { parm, ladder } = setup("live");
    const drag = ladder("count");
    drag.move({ x: press.x - 20, y: press.y - LADDER_RUNG_HEIGHT }); // onto 10
    drag.move({ x: press.x, y: press.y - LADDER_RUNG_HEIGHT });
    drag.release();
    expect(parm("count")).toBe(23);
  });

  it("a press without a move leaves no entry", () => {
    const { history, ladder, dispatched } = setup("live");
    ladder().release();
    expect(dispatched).toHaveLength(0);
    expect(history.canUndo()).toBe(false);
  });
});
