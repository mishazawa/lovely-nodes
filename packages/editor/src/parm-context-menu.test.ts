import { coreNodeTypes, createRegistry, getNodeType, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { parmContextMenu, type ParmMenuAction } from "./parm-context-menu.js";
import { knobsParms, parmTypes as knobTypes } from "./test/parm-fixtures.js";

const knobs = getNodeType(knobTypes, "test::knobs::v1");
if (knobs === undefined) throw new Error("fixture");
const parmTypes = createRegistry([...coreNodeTypes, knobs]);

function graph(): Graph {
  return {
    nodes: {
      "/box1": { type: "test::knobs::v1", parms: { ...knobsParms, gain: 2 }, flags: {} },
      "/t1": { type: "test::knobs::v1", parms: { ...knobsParms, count: { expr: "(ch ../box1/count)" } }, flags: { display: true } },
      "/sub": { type: "core::subnet::v1", parms: { inputs: 4, outputs: 1 }, flags: {} },
    },
    wires: [],
  };
}

function enabled(path: string, parm: string, copied: { node: string; parm: string } | null): ParmMenuAction[] {
  return parmContextMenu(graph(), parmTypes, path, parm, copied)
    .filter((row) => row.enabled)
    .map((row) => row.action);
}

describe("parmContextMenu", () => {
  it("offers only copy while nothing is copied, on a parm holding its default", () => {
    const rows = parmContextMenu(graph(), parmTypes, "/t1", "gain", null);
    expect(rows.map((row) => row.label)).toEqual([
      "Copy Parameter",
      "Paste Relative Reference",
      "Paste Absolute Reference",
      "Paste Value",
      "Revert to Default",
    ]);
    expect(enabled("/t1", "gain", null)).toEqual(["copy"]);
  });

  it("enables the pastes that would set something", () => {
    expect(enabled("/t1", "gain", { node: "/box1", parm: "gain" })).toEqual(["copy", "paste-relative", "paste-absolute", "paste-value"]);
    // The parm itself: no reference to itself, and its own value changes nothing.
    expect(enabled("/box1", "gain", { node: "/box1", parm: "gain" })).toEqual(["copy", "revert"]);
    // A string cannot become a float.
    expect(enabled("/t1", "gain", { node: "/box1", parm: "title" })).toEqual(["copy", "paste-relative", "paste-absolute"]);
  });

  it("offers Delete Expression on a parm holding one, and Edit Expression on a plain toggle or menu", () => {
    expect(enabled("/t1", "count", null)).toEqual(["copy", "delete-expression", "revert"]);
    expect(enabled("/t1", "loop", null)).toEqual(["copy", "edit-expression"]);
    expect(enabled("/t1", "dir", null)).toEqual(["copy", "edit-expression"]);
  });

  it("lets a parm fixed at creation only be copied", () => {
    expect(enabled("/sub", "inputs", { node: "/box1", parm: "count" })).toEqual(["copy"]);
  });

  it("is empty for a button, an unknown parm or a missing node", () => {
    expect(parmContextMenu(graph(), parmTypes, "/t1", "nope", null)).toEqual([]);
    expect(parmContextMenu(graph(), parmTypes, "/gone", "gain", null)).toEqual([]);
  });
});
