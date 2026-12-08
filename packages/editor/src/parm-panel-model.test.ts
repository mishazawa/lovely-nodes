import { createRegistry, validate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { parmPanelModel, sliderOf } from "./parm-panel-model.js";
import { graphOf, node, subnet, subnetTypes, wire } from "./test/fixtures.js";
import { blendGraph, cacheGraph, knobsGraph, knobsParms, parmTypes } from "./test/parm-fixtures.js";

describe("parmPanelModel", () => {
  it("lists what feeds each input of a subnet, numbered from 1", () => {
    const graph = graphOf({ "/file1": node("source"), "/net": subnet() }, [wire("/file1", "/net", 1)]);
    const model = parmPanelModel(graph, subnetTypes, "/net", []);
    expect(model?.inputs.map((input) => [input.label, input.source])).toEqual([
      ["Input 1", null],
      ["Input 2", { node: "/file1", output: 0 }],
      ["Input 3", null],
      ["Input 4", null],
    ]);
  });

  it("shows a subnet's inputs and outputs read-only, without a slider, and offers extract", () => {
    const graph = graphOf({ "/net": subnet() });
    const model = parmPanelModel(graph, subnetTypes, "/net", []);
    expect(model?.extractable).toBe(true);
    expect(model?.parms.map((parm) => [parm.name, parm.value, parm.readOnly, parm.slider])).toEqual([
      ["inputs", 4, true, null],
      ["outputs", 1, true, null],
    ]);
  });

  it("keeps other parms editable and other nodes not extractable", () => {
    const model = parmPanelModel(knobsGraph(), parmTypes, "/knobs", []);
    expect(model?.extractable).toBe(false);
    expect(model?.parms.every((parm) => !parm.readOnly)).toBe(true);
    expect(model?.parms.find((parm) => parm.name === "count")?.slider).not.toBeNull();
  });

  it("names the type by its label and carries its description and each parm's help", () => {
    const model = parmPanelModel(knobsGraph(), parmTypes, "/knobs", []);
    expect(model?.typeLabel).toBe("Knob Box");
    expect(model?.description).toBe("Every kind of parm, for tests.");
    expect(model?.parms.map((parm) => parm.help)).toEqual(["How many copies.", null, null, null, null]);
  });

  it("falls back to the short type name without a label, and to no description", () => {
    expect(parmPanelModel(graphOf({ "/net": subnet() }), subnetTypes, "/net", [])?.typeLabel).toBe("Subnetwork");
    const unknown = parmPanelModel(graphOf({ "/x": { type: "nope::thing::v1", parms: {}, flags: {} } }), parmTypes, "/x", []);
    expect(unknown?.typeLabel).toBe("thing");
    expect(unknown?.description).toBeNull();
  });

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
      { index: 0, label: "Main", help: "The picture the knobs act on.", required: true, source: { node: "/src", output: 0 }, multi: false, canMoveUp: false, canMoveDown: false },
      { index: 1, label: "Input 1", help: null, required: false, source: null, multi: false, canMoveUp: false, canMoveDown: false },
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

  it("shows an expression's text as a read-only expression field on every kind, with no slider", () => {
    const base = knobsGraph();
    const knobs = base.nodes["/knobs"];
    if (knobs === undefined) throw new Error("fixture");
    const parms = { count: { expr: "(ch ../knobs/gain)" }, gain: { expr: "" }, title: { expr: "(ch loop)" }, loop: { expr: "1" }, dir: { expr: "x" } };
    const graph = { ...base, nodes: { ...base.nodes, "/knobs": { ...knobs, parms } } };
    const model = parmPanelModel(graph, parmTypes, "/knobs", validate(graph, parmTypes));
    expect(model?.parms.map((parm) => [parm.name, parm.expression, parm.slider, parm.readOnly])).toEqual([
      ["count", "(ch ../knobs/gain)", null, false],
      ["gain", "", null, false],
      ["title", "(ch loop)", null, false],
      ["loop", "1", null, false],
      ["dir", "x", null, false],
    ]);
    // The menu offers its items to replace the expression with, and nothing invalid.
    expect(model?.parms.find((parm) => parm.name === "dir")?.menu.map((option) => option.valid)).toEqual([true, true]);
    expect(model?.problems).toEqual([]);
  });

  it("marks a string parm whose template says multiline, and no other kind", () => {
    const types = createRegistry([
      {
        type: "test::wrangle::v1",
        inputs: [],
        outputs: [],
        parms: [
          { name: "snippet", type: "string", default: "", multiline: true },
          { name: "group", type: "string", default: "" },
          { name: "count", type: "int", default: 1, multiline: true },
        ],
      },
    ]);
    const graph = graphOf({ "/w": { type: "test::wrangle::v1", parms: { snippet: "a = 1;\nb = 2;", group: "", count: 1 }, flags: {} } });
    const model = parmPanelModel(graph, types, "/w", []);
    expect(model?.parms.map((parm) => [parm.name, parm.multiline])).toEqual([
      ["snippet", true],
      ["group", false],
      ["count", false],
    ]);
    expect(model?.parms[0]?.value).toBe("a = 1;\nb = 2;");
  });

  it("gives a string parm with a menu its mode, and no other kind", () => {
    const types = createRegistry([
      {
        type: "test::blast::v1",
        inputs: [],
        outputs: [],
        parms: [
          { name: "group", type: "string", default: "", menu: "toggle" },
          { name: "attrib", type: "string", default: "", menu: "replace" },
          { name: "name", type: "string", default: "" },
          { name: "count", type: "int", default: 1, menu: "toggle" },
        ],
      },
    ]);
    const graph = graphOf({ "/b": { type: "test::blast::v1", parms: { group: "", attrib: "", name: "", count: 1 }, flags: {} } });
    const model = parmPanelModel(graph, types, "/b", []);
    expect(model?.parms.map((parm) => [parm.name, parm.hostMenu])).toEqual([
      ["group", "toggle"],
      ["attrib", "replace"],
      ["name", null],
      ["count", null],
    ]);
  });

  it("gives a node parm's picker filter, null without one (ADR 0038)", () => {
    const types = createRegistry([
      {
        type: "test::link::v1",
        inputs: [],
        outputs: [],
        parms: [
          { name: "end", type: "node", default: "", nodeTypes: ["test::end"] },
          { name: "any", type: "node", default: "" },
          { name: "text", type: "string", default: "", nodeTypes: ["test::end"] },
        ],
      },
    ]);
    const graph = graphOf({ "/l": { type: "test::link::v1", parms: { end: "", any: "", text: "" }, flags: {} } });
    expect(parmPanelModel(graph, types, "/l", [])?.parms.map((parm) => [parm.name, parm.nodeTypes])).toEqual([
      ["end", ["test::end"]],
      ["any", null],
      ["text", null],
    ]);
  });

  it("marks a string parm with a file hint, and no other (ADR 0037)", () => {
    const types = createRegistry([
      {
        type: "test::file::v1",
        inputs: [],
        outputs: [],
        parms: [
          { name: "path", type: "string", default: "", file: true },
          { name: "name", type: "string", default: "" },
          { name: "count", type: "int", default: 1, file: true },
        ],
      },
    ]);
    const graph = graphOf({ "/f": { type: "test::file::v1", parms: { path: "", name: "", count: 1 }, flags: {} } });
    expect(parmPanelModel(graph, types, "/f", [])?.parms.map((parm) => [parm.name, parm.file])).toEqual([
      ["path", true],
      ["name", false],
      ["count", false],
    ]);
  });

  it("lists the host's problems of the node after validate's and marks the parms they name", () => {
    const graph = { ...knobsGraph(), wires: [] };
    const problems = [
      ...validate(graph, parmTypes),
      { type: "adapter", path: "/knobs", severity: "warning", message: "title is long", parm: "title" } as const,
      { type: "adapter", path: "/knobs", severity: "warning", message: "gain clips", parm: "gain" } as const,
      { type: "adapter", path: "/knobs", severity: "error", message: "gain is not a number here", parm: "gain" } as const,
      { type: "adapter", path: "/knobs", severity: "error", message: "cook failed" } as const,
      { type: "adapter", path: "/src", severity: "error", message: "no such file", parm: "title" } as const,
    ];
    const model = parmPanelModel(graph, parmTypes, "/knobs", problems);
    expect(model?.problems.map((problem) => (problem.type === "adapter" ? problem.message : problem.type))).toEqual([
      "empty-input",
      "title is long",
      "gain clips",
      "gain is not a number here",
      "cook failed",
    ]);
    expect(model?.parms.map((parm) => [parm.name, parm.severity])).toEqual([
      ["count", null],
      ["gain", "error"],
      ["title", "warning"],
      ["loop", null],
      ["dir", null],
    ]);
  });

  it("marks the parm a problem of validate names", () => {
    const graph = graphOf({ "/knobs": { type: "test::knobs::v1", parms: { ...knobsParms, title: { expr: "(ch ../gone/x)" } }, flags: {} } });
    const model = parmPanelModel(graph, parmTypes, "/knobs", validate(graph, parmTypes));
    expect(model?.parms.find((parm) => parm.name === "title")?.severity).toBe("error");
    expect(model?.parms.find((parm) => parm.name === "gain")?.severity).toBeNull();
  });

  it("gives a plain value no expression", () => {
    const model = parmPanelModel(knobsGraph(), parmTypes, "/knobs", []);
    expect(model?.parms.every((parm) => parm.expression === null)).toBe(true);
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
      { index: 0, label: "Base", help: null, required: true, source: { node: "/a", output: 0 }, multi: false, canMoveUp: false, canMoveDown: false },
      { index: 1, label: "Layer 1", help: "Laid over the base in wire order.", required: true, source: { node: "/a", output: 0 }, multi: true, canMoveUp: false, canMoveDown: true },
      { index: 2, label: "Layer 2", help: "Laid over the base in wire order.", required: true, source: { node: "/b", output: 0 }, multi: true, canMoveUp: true, canMoveDown: true },
      { index: 3, label: "Layer 3", help: "Laid over the base in wire order.", required: false, source: { node: "/c", output: 0 }, multi: true, canMoveUp: true, canMoveDown: false },
    ]);
  });

  it("shows an empty multi-input as one unconnected row", () => {
    expect(parmPanelModel(blendGraph(), parmTypes, "/m", [])?.inputs).toEqual([
      { index: 0, label: "Input 0", help: null, required: false, source: null, multi: true, canMoveUp: false, canMoveDown: false },
    ]);
  });

  it("lists a button among the parms, holding nothing, with its help", () => {
    const model = parmPanelModel(cacheGraph(), parmTypes, "/cache1", []);
    expect(model?.parms.map((parm) => [parm.name, parm.label, parm.kind, parm.value, parm.slider, parm.help])).toEqual([
      ["file", "File", "string", "cache.bin", null, null],
      ["save", "Save to Cache", "button", null, null, "Stores what comes in, in the host's memory."],
      ["reload", "reload", "button", null, null, null],
    ]);
  });

  it("shows a node of an unknown type without fields", () => {
    const graph = { nodes: { "/odd": { type: "test::missing::v1", parms: { a: 1 }, flags: {} } }, wires: [] };
    const model = parmPanelModel(graph, parmTypes, "/odd", validate(graph, parmTypes));
    expect(model).toMatchObject({ known: false, inputs: [], parms: [] });
    expect(model?.problems.map((problem) => problem.type)).toContain("unknown-node-type");
  });

  it("gives int and float parms a slider and other kinds none", () => {
    const sliders = parmPanelModel(knobsGraph(), parmTypes, "/knobs", [])?.parms.map((parm) => [parm.name, parm.slider]);
    expect(sliders).toEqual([
      ["count", { min: 0, max: 10, step: 1 }],
      ["gain", { min: 0, max: 1, step: 0.01 }],
      ["title", null],
      ["loop", null],
      ["dir", null],
    ]);
  });
});

describe("sliderOf", () => {
  it("uses the template's range", () => {
    expect(sliderOf({ name: "f", type: "float", default: 0, range: [-2, 2] }, 0)).toEqual({ min: -2, max: 2, step: 0.04 });
    expect(sliderOf({ name: "i", type: "int", default: 0, range: [1, 5] }, 2)).toEqual({ min: 1, max: 5, step: 1 });
  });

  it("without a range, spans 0 to twice a default outside 0-1 (float) or 0-10 (int)", () => {
    expect(sliderOf({ name: "rate", type: "float", default: 25 }, 25)).toEqual({ min: 0, max: 50, step: 0.5 });
    expect(sliderOf({ name: "size", type: "int", default: 24 }, 24)).toEqual({ min: 0, max: 48, step: 1 });
    expect(sliderOf({ name: "shift", type: "float", default: -3 }, -3)).toEqual({ min: -6, max: 0, step: 0.06 });
  });

  it("grows the range to take in a value outside it", () => {
    expect(sliderOf({ name: "f", type: "float", default: 0.5 }, 4)).toEqual({ min: 0, max: 4, step: 0.04 });
    expect(sliderOf({ name: "i", type: "int", default: 3, range: [0, 10] }, -2)).toEqual({ min: -2, max: 10, step: 1 });
  });

  it("never gives an empty range", () => {
    expect(sliderOf({ name: "f", type: "float", default: 0, range: [2, 2] }, 2)).toEqual({ min: 2, max: 3, step: 0.01 });
  });

  it("gives other kinds no slider", () => {
    expect(sliderOf({ name: "s", type: "string", default: "" }, "")).toBeNull();
  });
});

describe("parmPanelModel: tuples and multiparms (ADR 0029)", () => {
  it("lays out a tuple as one row, a count, and each instance's head and block", async () => {
    const { addGraph, addTypes } = await import("./test/parm-fixtures.js");
    const model = parmPanelModel(addGraph(), addTypes, "/add1", []);
    const rows = model?.rows.map((row) => {
      switch (row.kind) {
        case "parm":
        case "count":
          return `${row.kind} ${row.parm.name}`;
        case "tuple":
          return `tuple ${row.label}: ${row.parms.map((parm) => parm.name).join(" ")}`;
        case "instance":
          return `instance ${row.multi} ${row.index}`;
      }
    });
    expect(rows).toEqual([
      "tuple Translate: tx ty tz",
      "count points",
      "instance points 1",
      "parm usept1",
      "tuple Point 1: pt1x pt1y pt1z",
      "instance points 2",
      "parm usept2",
      "tuple Point 2: pt2x pt2y pt2z",
      "parm note",
    ]);
    expect(model?.parms.find((parm) => parm.name === "pt2y")?.value).toBe(2);
    expect(model?.parms.find((parm) => parm.name === "pt2y")?.slider).toBeNull();
    expect(model?.parms.find((parm) => parm.name === "points")?.slider).not.toBeNull();
  });
});
