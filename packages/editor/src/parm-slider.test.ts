import { createStore } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { historyOver } from "./test/history-over.js";
import { parmEntryKey, startParmSliderDrag, type ParmUpdate } from "./parm-slider.js";
import { knobsGraph, parmTypes } from "./test/parm-fixtures.js";

function setup(mode: ParmUpdate) {
  const store = createStore({ graph: knobsGraph(), types: parmTypes });
  const history = historyOver(store, parmTypes);
  let batches = 0;
  store.subscribe(() => {
    batches += 1;
  });
  const gain = () => store.getGraph().nodes["/knobs"]?.parms["gain"];
  const drag = () => startParmSliderDrag({ store, history, types: parmTypes, path: "/knobs", parm: "gain", mode });
  return { history, gain, drag, batches: () => batches };
}

describe("parmEntryKey", () => {
  it("keys the entry by node path and parm name", () => {
    expect(parmEntryKey("/eq1", "contrast")).toBe("parm:/eq1/contrast");
  });
});

describe("startParmSliderDrag", () => {
  it("live: dispatches every step, and N steps undo in one step to the value before the drag", () => {
    const { history, gain, drag, batches } = setup("live");
    const slider = drag();
    for (const step of ["0.6", "0.7", "0.8", "0.9"]) slider.step(step);
    expect(batches()).toBe(4);
    expect(gain()).toBe(0.9);
    slider.release();
    expect(batches()).toBe(4);
    expect(history.getHistory().open).toBeNull();
    expect(history.undo()).toBe(true);
    expect(gain()).toBe(0.5);
    expect(history.canUndo()).toBe(false);
    expect(history.redo()).toBe(true);
    expect(gain()).toBe(0.9);
  });

  it("release: dispatches once, on release, with the last step's value, as one entry", () => {
    const { history, gain, drag, batches } = setup("release");
    const slider = drag();
    for (const step of ["0.6", "0.7", "0.8"]) slider.step(step);
    expect(batches()).toBe(0);
    expect(gain()).toBe(0.5);
    slider.release();
    expect(batches()).toBe(1);
    expect(gain()).toBe(0.8);
    expect(history.undo()).toBe(true);
    expect(gain()).toBe(0.5);
    expect(history.canUndo()).toBe(false);
  });

  it("release: dispatches nothing when let go on the start value or without a step", () => {
    const back = setup("release");
    const slider = back.drag();
    slider.step("0.9");
    slider.step("0.5");
    slider.release();
    expect(back.batches()).toBe(0);
    expect(back.history.canUndo()).toBe(false);

    const still = setup("release");
    still.drag().release();
    expect(still.batches()).toBe(0);
    expect(still.history.getHistory().open).toBeNull();
  });

  it("starts a separate entry for the next drag, and ignores steps after release", () => {
    const { history, gain, drag, batches } = setup("live");
    const first = drag();
    first.step("0.6");
    first.release();
    first.step("0.7");
    first.release();
    expect(batches()).toBe(1);
    const second = drag();
    second.step("0.8");
    second.release();
    expect(history.undo()).toBe(true);
    expect(gain()).toBe(0.6);
    expect(history.undo()).toBe(true);
    expect(gain()).toBe(0.5);
  });

  it("rounds an int parm's steps like its field", () => {
    const store = createStore({ graph: knobsGraph(), types: parmTypes });
    const history = historyOver(store, parmTypes);
    const slider = startParmSliderDrag({ store, history, types: parmTypes, path: "/knobs", parm: "count", mode: "live" });
    slider.step("5.4");
    slider.release();
    expect(store.getGraph().nodes["/knobs"]?.parms["count"]).toBe(5);
  });
});
