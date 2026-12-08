import { createRegistry, coreNodeTypes } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { initialEditorState } from "./editor-state.js";
import type { ParmDrag } from "./gesture-phases.js";
import { parmDragStep, type ParmDragStepInput } from "./parm-drag-steps.js";
import { knobsGraph, parmTypes } from "./test/parm-fixtures.js";

const graph = knobsGraph();
const state = initialEditorState(graph);
const gain: ParmDrag = { kind: "parm", path: "/knobs", parms: ["gain"] };

function input(drag: ParmDrag | null): ParmDragStepInput {
  return { state, graph, types: parmTypes, drag };
}

describe("parmDragStep", () => {
  it("a start begins the drag on the parm and changes nothing", () => {
    const step = parmDragStep(input(null), { type: "parm/drag-start", path: "/knobs", parm: "gain" });
    expect(step).toEqual({ state, transaction: null, message: null, drag: gain });
  });

  it("refuses a start on a missing node or parm, with a message", () => {
    const noNode = parmDragStep(input(null), { type: "parm/drag-start", path: "/gone", parm: "gain" });
    expect(noNode.drag).toBeNull();
    expect(noNode.message).toBe("No node at /gone");
    const noParm = parmDragStep(input(null), { type: "parm/drag-start", path: "/knobs", parm: "nope" });
    expect(noParm.drag).toBeNull();
    expect(noParm.message).toBe("/knobs has no parm nope");
    expect(noParm.state).toBe(state);
  });

  it("refuses a start on a parm fixed at creation", () => {
    const types = createRegistry([...coreNodeTypes]);
    const withSubnet = { nodes: { "/net": { type: "core::subnet::v1", parms: { inputs: 1, outputs: 1 }, flags: {} } }, wires: [] };
    const step = parmDragStep({ state, graph: withSubnet, types, drag: null }, { type: "parm/drag-start", path: "/net", parm: "inputs" });
    expect(step.drag).toBeNull();
    expect(step.message).not.toBeNull();
  });

  it("a step sets the dragged parm from its text and keeps the drag", () => {
    const step = parmDragStep(input(gain), { type: "parm/drag-step", input: "0.75" });
    expect(step.transaction).toEqual([{ type: "parm/set", path: "/knobs", parm: "gain", value: 0.75 }]);
    expect(step.drag).toBe(gain);
  });

  it("a step on the value the parm holds, or on text that is no value, sends nothing", () => {
    expect(parmDragStep(input(gain), { type: "parm/drag-step", input: "0.5" }).transaction).toBeNull();
    expect(parmDragStep(input(gain), { type: "parm/drag-step", input: "abc" }).transaction).toBeNull();
  });

  it("rounds an int parm's step like its field", () => {
    const count: ParmDrag = { kind: "parm", path: "/knobs", parms: ["count"] };
    const step = parmDragStep(input(count), { type: "parm/drag-step", input: "5.4" });
    expect(step.transaction).toEqual([{ type: "parm/set", path: "/knobs", parm: "count", value: 5 }]);
  });

  it("drags several parms of one node, each step setting those that change (ADR 0042)", () => {
    const start = parmDragStep(input(null), { type: "parm/drag-start", path: "/knobs", parms: ["gain", "count"] });
    const both: ParmDrag = { kind: "parm", path: "/knobs", parms: ["gain", "count"] };
    expect(start.drag).toEqual(both);
    const step = parmDragStep(input(both), { type: "parm/drag-step", inputs: ["0.5", "7"] });
    expect(step.transaction).toEqual([{ type: "parm/set", path: "/knobs", parm: "count", value: 7 }]);
    expect(parmDragStep(input(both), { type: "parm/drag-step", inputs: ["0.5", "3"] }).transaction).toBeNull();
    // A one-input step drives the first parm.
    expect(parmDragStep(input(both), { type: "parm/drag-step", input: "0.25" }).transaction).toEqual([
      { type: "parm/set", path: "/knobs", parm: "gain", value: 0.25 },
    ]);
  });

  it("refuses a start when any of the parms is missing, or none is named", () => {
    expect(parmDragStep(input(null), { type: "parm/drag-start", path: "/knobs", parms: ["gain", "nope"] }).drag).toBeNull();
    expect(parmDragStep(input(null), { type: "parm/drag-start", path: "/knobs", parms: [] }).drag).toBeNull();
  });

  it("the end stops the drag", () => {
    expect(parmDragStep(input(gain), { type: "parm/drag-end" })).toEqual({ state, transaction: null, message: null, drag: null });
  });
});
