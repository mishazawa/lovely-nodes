import { describe, expect, it } from "vitest";
import type { Graph, GraphNode, ParmValue, Wire } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { acceptsPortType, validate } from "./validate.js";

const types: NodeTypeRegistry = createRegistry([
  {
    type: "test::video::v1",
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [{ name: "mode", type: "menu", default: "a", menuItems: ["a", "b"] }],
  },
  { type: "test::audio::v1", inputs: [], outputs: [{ type: "audio" }], parms: [] },
  {
    type: "test::vfilter::v1",
    inputs: [{ accepts: ["video"] }],
    outputs: [{ type: "video" }],
    parms: [{ name: "radius", type: "float", default: 1 }],
  },
  {
    type: "test::overlay::v1",
    inputs: [{ accepts: ["video"] }, { accepts: ["video"] }, { accepts: ["video"] }],
    outputs: [{ type: "video" }],
    minInputs: 2,
    parms: [],
  },
  { type: "test::any::v1", inputs: [{ accepts: ["*"] }], outputs: [], parms: [] },
  { type: "test::tovideo::v1", inputs: [{ accepts: ["audio"] }], outputs: [{ type: "video" }], parms: [] },
]);

function node(type: string, options: { parms?: Record<string, ParmValue>; bypass?: boolean } = {}): GraphNode {
  return { type, parms: options.parms ?? {}, flags: options.bypass === true ? { bypass: true } : {} };
}

function wire(from: string, to: string, input = 0, output = 0): Wire {
  return { from: { node: from, output }, to: { node: to, input } };
}

describe("acceptsPortType", () => {
  it("accepts a listed type and anything for *", () => {
    expect(acceptsPortType({ accepts: ["video", "image"] }, "image")).toBe(true);
    expect(acceptsPortType({ accepts: ["video"] }, "audio")).toBe(false);
    expect(acceptsPortType({ accepts: ["*"] }, "audio")).toBe(true);
  });
});

describe("validate", () => {
  it("finds no problems in a well-formed graph", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1", { parms: { mode: "b" } }),
        "/blur": node("test::vfilter::v1", { parms: { radius: 2 } }),
      },
      wires: [wire("/src", "/blur")],
    };
    expect(validate(graph, types)).toEqual([]);
  });

  it("reports an unknown node type and checks nothing else on that node", () => {
    const graph: Graph = {
      nodes: { "/x": node("test::gone::v1", { parms: { whatever: 1 } }) },
      wires: [],
    };
    expect(validate(graph, types)).toEqual([{ type: "unknown-node-type", path: "/x", nodeType: "test::gone::v1" }]);
  });

  it("does not type-check wires touching a node of unknown type", () => {
    const graph: Graph = {
      nodes: { "/x": node("test::gone::v1"), "/blur": node("test::vfilter::v1") },
      wires: [wire("/x", "/blur")],
    };
    expect(validate(graph, types)).toEqual([{ type: "unknown-node-type", path: "/x", nodeType: "test::gone::v1" }]);
  });

  it("reports a parm the node type does not declare", () => {
    const graph: Graph = {
      nodes: { "/src": node("test::video::v1", { parms: { mode: "a", speed: 3 } }) },
      wires: [],
    };
    expect(validate(graph, types)).toEqual([{ type: "undeclared-parm", path: "/src", parm: "speed" }]);
  });

  it("reports a menu token that is not in menuItems", () => {
    const graph: Graph = {
      nodes: { "/src": node("test::video::v1", { parms: { mode: "c" } }) },
      wires: [],
    };
    expect(validate(graph, types)).toEqual([
      { type: "invalid-menu-token", path: "/src", parm: "mode", value: "c", menuItems: ["a", "b"] },
    ]);
  });

  it("reports an empty required input but not an empty optional one", () => {
    const graph: Graph = {
      nodes: { "/a": node("test::video::v1"), "/over": node("test::overlay::v1") },
      wires: [wire("/a", "/over")],
    };
    expect(validate(graph, types)).toEqual([{ type: "empty-input", path: "/over", input: 1 }]);
  });

  it("treats every input as required when minInputs is not given", () => {
    const graph: Graph = { nodes: { "/blur": node("test::vfilter::v1") }, wires: [] };
    expect(validate(graph, types)).toEqual([{ type: "empty-input", path: "/blur", input: 0 }]);
  });

  it("reports a wire whose output type the input does not accept", () => {
    const graph: Graph = {
      nodes: { "/snd": node("test::audio::v1"), "/blur": node("test::vfilter::v1") },
      wires: [wire("/snd", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      {
        type: "port-type-mismatch",
        path: "/blur",
        input: 0,
        from: { node: "/snd", output: 0 },
        portType: "audio",
        accepts: ["video"],
      },
    ]);
  });

  it("lets an input that accepts * take any type", () => {
    const graph: Graph = {
      nodes: { "/snd": node("test::audio::v1"), "/sink": node("test::any::v1") },
      wires: [wire("/snd", "/sink")],
    };
    expect(validate(graph, types)).toEqual([]);
  });

  it("reports a wire to or from a port the node type does not have", () => {
    const graph: Graph = {
      nodes: { "/a": node("test::video::v1"), "/blur": node("test::vfilter::v1") },
      wires: [wire("/a", "/blur"), wire("/a", "/blur", 4, 2)],
    };
    expect(validate(graph, types)).toEqual([
      { type: "port-out-of-range", path: "/a", port: "output", index: 2 },
      { type: "port-out-of-range", path: "/blur", port: "input", index: 4 },
    ]);
  });

  it("reports a bypassed node that would forward a type other than its output 0 type", () => {
    const graph: Graph = {
      nodes: {
        "/snd": node("test::audio::v1"),
        "/conv": node("test::tovideo::v1", { bypass: true }),
        "/blur": node("test::vfilter::v1"),
      },
      wires: [wire("/snd", "/conv"), wire("/conv", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      { type: "bypass-type-mismatch", path: "/conv", inputType: "audio", outputType: "video" },
    ]);
  });

  it("does not report a bypassed node that forwards its own output type", () => {
    const graph: Graph = {
      nodes: {
        "/a": node("test::video::v1"),
        "/b": node("test::vfilter::v1", { bypass: true }),
        "/c": node("test::vfilter::v1"),
      },
      wires: [wire("/a", "/b"), wire("/b", "/c")],
    };
    expect(validate(graph, types)).toEqual([]);
  });

  it("reports a bypassed node's empty input 0 on its consumer, not on the bypassed node", () => {
    const graph: Graph = {
      nodes: { "/b": node("test::vfilter::v1", { bypass: true }), "/c": node("test::vfilter::v1") },
      wires: [wire("/b", "/c")],
    };
    expect(validate(graph, types)).toEqual([{ type: "empty-input", path: "/c", input: 0 }]);
  });

  it("reports the empty input through a chain of bypassed nodes", () => {
    const graph: Graph = {
      nodes: {
        "/a": node("test::vfilter::v1", { bypass: true }),
        "/b": node("test::vfilter::v1", { bypass: true }),
        "/c": node("test::overlay::v1"),
        "/d": node("test::video::v1"),
      },
      wires: [wire("/a", "/b"), wire("/d", "/c"), wire("/b", "/c", 1)],
    };
    expect(validate(graph, types)).toEqual([{ type: "empty-input", path: "/c", input: 1 }]);
  });

  it("reports nothing for a bypassed node with an empty input that feeds nothing", () => {
    const graph: Graph = { nodes: { "/b": node("test::vfilter::v1", { bypass: true }) }, wires: [] };
    expect(validate(graph, types)).toEqual([]);
  });

  it("orders problems by node path", () => {
    const graph: Graph = {
      nodes: { "/z": node("test::vfilter::v1"), "/a": node("test::gone::v1") },
      wires: [],
    };
    expect(validate(graph, types).map((problem) => problem.path)).toEqual(["/a", "/z"]);
  });
});
