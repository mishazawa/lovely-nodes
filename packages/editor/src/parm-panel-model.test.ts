import { validate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { parmPanelModel } from "./parm-panel-model.js";
import { blendGraph, knobsGraph, parmTypes } from "./test/parm-fixtures.js";

describe("parmPanelModel", () => {
  it("is null without a selected node or for a path that is gone", () => {
    expect(parmPanelModel(knobsGraph(), parmTypes, null, [])).toBeNull();
    expect(parmPanelModel(knobsGraph(), parmTypes, "/gone", [])).toBeNull();
  });

  it("lists name, type, flags, inputs and one field per parm template", () => {
    const model = parmPanelModel(knobsGraph(), parmTypes, "/knobs", []);
    expect(model).toMatchObject({
      path: "/knobs",
      name: "knobs",
      nodeType: "test::knobs::v1",
      known: true,
      display: true,
      bypass: false,
      problems: [],
    });
    expect(model?.inputs).toEqual([
      { index: 0, label: "Main", required: true, source: { node: "/src", output: 0 }, multi: false, canMoveUp: false, canMoveDown: false },
      { index: 1, label: "Input 1", required: false, source: null, multi: false, canMoveUp: false, canMoveDown: false },
    ]);
    expect(model?.parms.map((parm) => [parm.name, parm.label, parm.kind, parm.value])).toEqual([
      ["count", "Count", "int", 3],
      ["gain", "gain", "float", 0.5],
      ["title", "Title", "string", "hello"],
      ["loop", "Loop", "toggle", false],
      ["dir", "Direction", "menu", "clock"],
    ]);
  });

  it("labels menu items with menuLabels", () => {
    const dir = parmPanelModel(knobsGraph(), parmTypes, "/knobs", [])?.parms.find((parm) => parm.name === "dir");
    expect(dir?.menu).toEqual([
      { token: "clock", label: "Clockwise", valid: true },
      { token: "cclock", label: "Counter-clockwise", valid: true },
    ]);
  });

  it("keeps a stored token that is not a menu item, marked invalid, next to the node's problem", () => {
    const base = knobsGraph();
    const knobs = base.nodes["/knobs"];
    if (knobs === undefined) throw new Error("fixture");
    const graph = { ...base, nodes: { ...base.nodes, "/knobs": { ...knobs, parms: { ...knobs.parms, dir: "up" } } } };
    const model = parmPanelModel(graph, parmTypes, "/knobs", validate(graph, parmTypes));
    expect(model?.parms.find((parm) => parm.name === "dir")?.menu.at(-1)).toEqual({ token: "up", label: "up", valid: false });
    expect(model?.problems.map((problem) => problem.type)).toEqual(["invalid-menu-token"]);
  });

  it("keeps only the node's own problems", () => {
    const graph = { ...knobsGraph(), wires: [] };
    const problems = validate(graph, parmTypes);
    expect(parmPanelModel(graph, parmTypes, "/knobs", problems)?.problems).toEqual([
      { type: "empty-input", path: "/knobs", input: 0 },
    ]);
    expect(parmPanelModel(graph, parmTypes, "/src", problems)?.problems).toEqual([]);
  });

  it("lists a multi-input's wires in order after the fixed inputs, movable within the list", () => {
    const model = parmPanelModel(blendGraph(), parmTypes, "/blend", []);
    expect(model?.inputs).toEqual([
      { index: 0, label: "Base", required: true, source: { node: "/a", output: 0 }, multi: false, canMoveUp: false, canMoveDown: false },
      { index: 1, label: "Layer 1", required: true, source: { node: "/a", output: 0 }, multi: true, canMoveUp: false, canMoveDown: true },
      { index: 2, label: "Layer 2", required: true, source: { node: "/b", output: 0 }, multi: true, canMoveUp: true, canMoveDown: true },
      { index: 3, label: "Layer 3", required: false, source: { node: "/c", output: 0 }, multi: true, canMoveUp: true, canMoveDown: false },
    ]);
  });

  it("shows an empty multi-input as one unconnected row", () => {
    expect(parmPanelModel(blendGraph(), parmTypes, "/m", [])?.inputs).toEqual([
      { index: 0, label: "Input 0", required: false, source: null, multi: true, canMoveUp: false, canMoveDown: false },
    ]);
  });

  it("shows a node of an unknown type without fields", () => {
    const graph = { nodes: { "/odd": { type: "test::missing::v1", parms: { a: 1 }, flags: {} } }, wires: [] };
    const model = parmPanelModel(graph, parmTypes, "/odd", validate(graph, parmTypes));
    expect(model).toMatchObject({ known: false, inputs: [], parms: [] });
    expect(model?.problems.map((problem) => problem.type)).toContain("unknown-node-type");
  });
});
