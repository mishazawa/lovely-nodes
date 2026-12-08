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

  it("reports nothing for an expression on a menu or any other parm", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1", { parms: { mode: { expr: "(ch ../blur/radius)" } } }),
        "/blur": node("test::vfilter::v1", { parms: { radius: { expr: "not a number" } } }),
      },
      wires: [wire("/src", "/blur")],
    };
    expect(validate(graph, types)).toEqual([]);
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

  it("checks a bypassed node's consumer against the forwarded type, not the bypassed node's output type", () => {
    const graph: Graph = {
      nodes: {
        "/snd": node("test::audio::v1"),
        "/conv": node("test::tovideo::v1", { bypass: true }),
        "/blur": node("test::vfilter::v1"),
      },
      wires: [wire("/snd", "/conv"), wire("/conv", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      {
        type: "port-type-mismatch",
        path: "/blur",
        input: 0,
        from: { node: "/conv", output: 0 },
        portType: "audio",
        accepts: ["video"],
      },
    ]);
  });

  it("reports nothing on a bypassed node whose inputs don't accept what is wired in (pass-through)", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1"),
        "/conv": node("test::tovideo::v1", { bypass: true }),
        "/blur": node("test::vfilter::v1"),
      },
      wires: [wire("/src", "/conv"), wire("/conv", "/blur")],
    };
    expect(validate(graph, types)).toEqual([]);
  });

  it("looks through a chain of bypassed nodes for the forwarded type", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1"),
        "/c1": node("test::tovideo::v1", { bypass: true }),
        "/c2": node("test::tovideo::v1", { bypass: true }),
        "/blur": node("test::vfilter::v1"),
      },
      wires: [wire("/src", "/c1"), wire("/c1", "/c2"), wire("/c2", "/blur")],
    };
    expect(validate(graph, types)).toEqual([]);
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

describe("validate: references (ADR 0023)", () => {
  function expr(text: string): ParmValue {
    return { expr: text };
  }

  it("reports a reference to a node that does not exist", () => {
    const graph: Graph = {
      nodes: { "/blur": node("test::vfilter::v1", { parms: { radius: expr("(ch ../gone/size)") } }) },
      wires: [],
    };
    expect(validate(graph, types).filter((problem) => problem.type === "broken-reference")).toEqual([
      { type: "broken-reference", path: "/blur", parm: "radius", reference: "../gone/size", target: "/gone/size", reason: "no-node" },
    ]);
  });

  it("reports a reference to a parm the target node does not hold", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1", { parms: { mode: "a" } }),
        "/blur": node("test::vfilter::v1", { parms: { radius: expr("(ch /src/size)") } }),
      },
      wires: [wire("/src", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      { type: "broken-reference", path: "/blur", parm: "radius", reference: "/src/size", target: "/src/size", reason: "no-parm" },
    ]);
  });

  it("reports a reference that climbs above the root with a null target", () => {
    const graph: Graph = {
      nodes: { "/blur": node("test::vfilter::v1", { parms: { radius: expr("(ch ../../x)") } }), "/src": node("test::video::v1", { parms: { mode: "a" } }) },
      wires: [wire("/src", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      { type: "broken-reference", path: "/blur", parm: "radius", reference: "../../x", target: null, reason: "above-root" },
    ]);
  });

  it("reports each broken reference of one parm, in text order", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1", { parms: { mode: "a" } }),
        "/blur": node("test::vfilter::v1", { parms: { radius: expr("(+ (ch ../a/x) (ch ../src/mode) (ch nope))") } }),
      },
      wires: [wire("/src", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      { type: "broken-reference", path: "/blur", parm: "radius", reference: "../a/x", target: "/a/x", reason: "no-node" },
      { type: "broken-reference", path: "/blur", parm: "radius", reference: "nope", target: "/blur/nope", reason: "no-parm" },
    ]);
  });

  it("accepts a reference to a parm an unknown-type node keeps, and checks references held by one", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1", { parms: { mode: "a" } }),
        "/blur": node("test::vfilter::v1", { parms: { radius: expr("(ch ../x/whatever)") } }),
        "/x": node("test::gone::v1", { parms: { whatever: 1, held: expr("(ch ../gone/p)") } }),
      },
      wires: [wire("/src", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      { type: "unknown-node-type", path: "/x", nodeType: "test::gone::v1" },
      { type: "broken-reference", path: "/x", parm: "held", reference: "../gone/p", target: "/gone/p", reason: "no-node" },
    ]);
  });

  it("writes a target in the root as /parm", () => {
    const graph: Graph = {
      nodes: { "/a": node("test::gone::v1", { parms: { p: expr("(ch ../q)") } }) },
      wires: [],
    };
    expect(validate(graph, types)).toContainEqual({
      type: "broken-reference",
      path: "/a",
      parm: "p",
      reference: "../q",
      target: "/q",
      reason: "no-node",
    });
  });

  it("reports a self-reference", () => {
    const graph: Graph = {
      nodes: {
        "/src": node("test::video::v1", { parms: { mode: "a" } }),
        "/blur": node("test::vfilter::v1", { parms: { radius: expr("(* 2 (ch radius))") } }),
      },
      wires: [wire("/src", "/blur")],
    };
    expect(validate(graph, types)).toEqual([
      { type: "reference-cycle", path: "/blur", parm: "radius", cycle: [{ path: "/blur", parm: "radius" }] },
    ]);
  });

  it("reports a cycle of two parms on each of them", () => {
    const graph: Graph = {
      nodes: {
        "/a": node("test::gone::v1", { parms: { x: expr("(ch y)"), y: expr("(ch x)") } }),
      },
      wires: [],
    };
    const cycle = [
      { path: "/a", parm: "x" },
      { path: "/a", parm: "y" },
    ];
    expect(validate(graph, types).filter((problem) => problem.type === "reference-cycle")).toEqual([
      { type: "reference-cycle", path: "/a", parm: "x", cycle },
      { type: "reference-cycle", path: "/a", parm: "y", cycle },
    ]);
  });

  it("reports a cycle through three nodes on each of them, and nothing on a chain that does not close", () => {
    const graph: Graph = {
      nodes: {
        "/c": node("test::gone::v1", { parms: { p: expr("(ch ../a/p)") } }),
        "/a": node("test::gone::v1", { parms: { p: expr("(ch ../b/p)") } }),
        "/b": node("test::gone::v1", { parms: { p: expr("(ch ../c/p)") } }),
        "/chain1": node("test::gone::v1", { parms: { p: expr("(ch ../chain2/p)") } }),
        "/chain2": node("test::gone::v1", { parms: { p: expr("(ch ../chain3/p)") } }),
        "/chain3": node("test::gone::v1", { parms: { p: 1 } }),
      },
      wires: [],
    };
    const cycle = [
      { path: "/a", parm: "p" },
      { path: "/b", parm: "p" },
      { path: "/c", parm: "p" },
    ];
    expect(validate(graph, types).filter((problem) => problem.type !== "unknown-node-type")).toEqual([
      { type: "reference-cycle", path: "/a", parm: "p", cycle },
      { type: "reference-cycle", path: "/b", parm: "p", cycle },
      { type: "reference-cycle", path: "/c", parm: "p", cycle },
    ]);
  });

  it("resolves references against another node table when given one", () => {
    // An adapter validating a subgraph resolves references against the whole graph.
    const whole: Graph = {
      nodes: {
        "/src": node("test::video::v1", { parms: { mode: expr("(ch ../other/mode)") } }),
        "/other": node("test::video::v1", { parms: { mode: expr("(ch ../src/mode)") } }),
      },
      wires: [],
    };
    const part: Graph = { nodes: { "/src": whole.nodes["/src"] ?? node("test::video::v1") }, wires: [] };
    expect(validate(part, types)).toEqual([
      { type: "broken-reference", path: "/src", parm: "mode", reference: "../other/mode", target: "/other/mode", reason: "no-node" },
    ]);
    expect(validate(part, types, { references: whole.nodes })).toEqual([
      {
        type: "reference-cycle",
        path: "/src",
        parm: "mode",
        cycle: [
          { path: "/other", parm: "mode" },
          { path: "/src", parm: "mode" },
        ],
      },
    ]);
  });
});
