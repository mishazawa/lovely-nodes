import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
import { displayHolder, displaySuccessor } from "./display.js";
import { DOT_TYPE, isDot } from "./dot.js";
import { effectiveSource, sourceThroughSubnets } from "./effective-source.js";
import { flattenSubnets } from "./flatten-subnets.js";
import { emptyGraph, type Graph, type GraphNode, type Wire } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { saveGraph } from "./save-graph.js";
import { SUBNET_TYPE, coreNodeTypes } from "./subnet.js";
import { validate } from "./validate.js";
import { compareWires } from "./wires.js";

const types: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  { type: "test::video::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: "test::audio::v1", inputs: [], outputs: [{ type: "audio" }], parms: [] },
  { type: "test::vfilter::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
  { type: "test::merge::v1", inputs: [], multiInput: { accepts: ["video"], min: 1 }, outputs: [{ type: "video" }], parms: [] },
]);

const video: GraphNode = { type: "test::video::v1", parms: {}, flags: {} };
const audio: GraphNode = { type: "test::audio::v1", parms: {}, flags: {} };
const vfilter: GraphNode = { type: "test::vfilter::v1", parms: {}, flags: {} };
const dot: GraphNode = { type: DOT_TYPE, parms: {}, flags: {} };
const displayed = (node: GraphNode): GraphNode => ({ ...node, flags: { display: true } });

function wire(from: string, to: string, input = 0): Wire {
  return { from: { node: from, output: 0 }, to: { node: to, input } };
}

function graphOf(nodes: Readonly<Record<string, GraphNode>>, wires: readonly Wire[]): Graph {
  return { nodes, wires: [...wires].sort(compareWires) };
}

function apply(graph: Graph, command: Command): Graph {
  const result = applyCommand(graph, command, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result.graph;
}

function applyAll(commands: readonly Command[]): Graph {
  let graph = emptyGraph();
  for (const command of commands) graph = apply(graph, command);
  return graph;
}

describe("the dot node type", () => {
  it("is a core type with one input and one output, both `*`, the input optional", () => {
    const dotType = types[DOT_TYPE];
    expect(dotType).toMatchObject({ type: DOT_TYPE, label: "Dot", inputs: [{ accepts: ["*"] }], outputs: [{ type: "*" }], minInputs: 0, parms: [] });
    expect(isDot(dot)).toBe(true);
    expect(isDot(video)).toBe(false);
    expect(isDot(undefined)).toBe(false);
  });

  it("is named dot1, dot2, … like any node", () => {
    const graph = applyAll([
      { type: "node/create", nodeType: DOT_TYPE, parent: "/" },
      { type: "node/create", nodeType: DOT_TYPE, parent: "/" },
    ]);
    expect(Object.keys(graph.nodes).sort()).toEqual(["/dot1", "/dot2"]);
  });
});

describe("validate through a dot", () => {
  it("looks through a dot: a mismatch lands on the consumer, not the dot", () => {
    const graph = graphOf({ "/a": audio, "/dot1": dot, "/f": vfilter }, [wire("/a", "/dot1"), wire("/dot1", "/f")]);
    expect(validate(graph, types)).toEqual([
      { type: "port-type-mismatch", path: "/f", input: 0, from: { node: "/dot1", output: 0 }, portType: "audio", accepts: ["video"] },
    ]);
  });

  it("follows a chain of dots and accepts a matching type", () => {
    const graph = graphOf(
      { "/v": video, "/dot1": dot, "/dot2": dot, "/f": vfilter },
      [wire("/v", "/dot1"), wire("/dot1", "/dot2"), wire("/dot2", "/f")],
    );
    expect(validate(graph, types)).toEqual([]);
    expect(effectiveSource(graph, { node: "/f", input: 0 })).toEqual({ node: "/v", output: 0 });
    expect(sourceThroughSubnets(graph, { node: "/dot2", output: 0 })).toEqual({ node: "/v", output: 0 });
  });

  it("reports an empty dot input on every consumer, not on the dot", () => {
    const graph = graphOf(
      { "/dot1": dot, "/f": vfilter, "/g": vfilter },
      [wire("/dot1", "/f"), wire("/dot1", "/g")],
    );
    expect(validate(graph, types)).toEqual([
      { type: "empty-input", path: "/f", input: 0 },
      { type: "empty-input", path: "/g", input: 0 },
    ]);
  });

  it("counts a multi-input wire from an empty dot as receiving nothing", () => {
    const graph = graphOf({ "/dot1": dot, "/m": { type: "test::merge::v1", parms: {}, flags: {} } }, [wire("/dot1", "/m")]);
    expect(validate(graph, types)).toEqual([{ type: "too-few-inputs", path: "/m", min: 1, count: 0 }]);
  });

  it("looks through a dot into a bypassed node", () => {
    const bypassed: GraphNode = { ...vfilter, flags: { bypass: true } };
    const graph = graphOf(
      { "/a": audio, "/b": bypassed, "/dot1": dot, "/f": vfilter },
      [wire("/a", "/b"), wire("/b", "/dot1"), wire("/dot1", "/f")],
    );
    expect(effectiveSource(graph, { node: "/f", input: 0 })).toEqual({ node: "/a", output: 0 });
  });

  it("does not loop forever on a cycle of dots", () => {
    const graph = graphOf({ "/dot1": dot, "/dot2": dot, "/f": vfilter }, [wire("/dot1", "/dot2"), wire("/dot2", "/dot1"), wire("/dot2", "/f")]);
    expect(effectiveSource(graph, { node: "/f", input: 0 })).toBeUndefined();
  });
});

describe("flags on a dot", () => {
  it("refuses flag/set on a dot, whatever the flag or value", () => {
    const graph = graphOf({ "/v": displayed(video), "/dot1": dot }, []);
    for (const flag of ["display", "bypass", "template", "lock"] as const) {
      for (const value of [true, false]) {
        const result = applyCommand(graph, { type: "flag/set", path: "/dot1", flag, value }, types);
        expect(result).toEqual({ ok: false, error: { type: "flag-on-dot", path: "/dot1", flag } });
      }
    }
  });

  it("refuses creating a dot with a flag", () => {
    const result = applyCommand(emptyGraph(), { type: "node/create", nodeType: DOT_TYPE, parent: "/", flags: { bypass: true } }, types);
    expect(result).toEqual({ ok: false, error: { type: "flag-on-dot", path: "/dot1", flag: "bypass" } });
  });

  it("drops a dot's flags when loading", () => {
    const loaded = loadGraph(
      { format: "lovely-nodes", version: 1, nodes: { "/dot1": { type: DOT_TYPE, flags: { display: true, bypass: true, template: true, lock: true } } }, wires: [] },
      types,
    );
    expect(loaded.ok && loaded.graph.nodes["/dot1"]).toEqual(dot);
  });
});

describe("display skips dots", () => {
  it("a dot created first does not get display; the first other node does", () => {
    const withDot = applyAll([{ type: "node/create", nodeType: DOT_TYPE, parent: "/" }]);
    expect(displayHolder(withDot, "/")).toBeUndefined();
    const graph = apply(withDot, { type: "node/create", nodeType: "test::video::v1", parent: "/" });
    expect(displayHolder(graph, "/")).toBe("/video1");
  });

  it("a dot created later leaves display where it is", () => {
    const graph = applyAll([
      { type: "node/create", nodeType: "test::video::v1", parent: "/" },
      { type: "node/create", nodeType: DOT_TYPE, parent: "/" },
    ]);
    expect(displayHolder(graph, "/")).toBe("/video1");
    expect(graph.nodes["/dot1"]?.flags).toEqual({});
  });

  it("the successor looks up through dots to the node feeding them", () => {
    const graph = graphOf(
      { "/a": video, "/dot1": dot, "/dot2": dot, "/f": displayed(vfilter) },
      [wire("/a", "/dot1"), wire("/dot1", "/dot2"), wire("/dot2", "/f")],
    );
    expect(displaySuccessor(graph, "/f")).toBe("/a");
    const after = apply(graph, { type: "node/delete", path: "/f" });
    expect(displayHolder(after, "/")).toBe("/a");
  });

  it("falls back to the first sibling that is not a dot when the dots lead to nothing", () => {
    const graph = graphOf(
      { "/a_dot": dot, "/b": video, "/f": displayed(vfilter) },
      [wire("/a_dot", "/f")],
    );
    expect(displaySuccessor(graph, "/f")).toBe("/b");
  });

  it("leaves a network with only dots without display", () => {
    const graph = graphOf({ "/dot1": dot, "/dot2": dot, "/v": displayed(video) }, [wire("/v", "/dot1")]);
    const after = apply(graph, { type: "node/delete", path: "/v" });
    expect(displayHolder(after, "/")).toBeUndefined();
  });

  it("undoing the delete puts display back", () => {
    const graph = graphOf({ "/a": video, "/dot1": dot, "/f": displayed(vfilter) }, [wire("/a", "/dot1"), wire("/dot1", "/f")]);
    const result = applyCommand(graph, { type: "node/delete", path: "/f" }, types);
    if (!result.ok) throw new Error(result.error.type);
    let undone = result.graph;
    for (const command of result.inverse) undone = apply(undone, command);
    expect(undone).toEqual(graph);
  });

  it("a node reparented into a subnet holding only dots arrives with display; a dot never does", () => {
    const graph = graphOf(
      { "/sub": displayed({ type: SUBNET_TYPE, parms: { inputs: 4, outputs: 1 }, flags: {} }), "/sub/dot1": dot, "/v": video, "/dot2": dot },
      [],
    );
    const movedDot = apply(graph, { type: "node/reparent", path: "/dot2", parent: "/sub" });
    expect(movedDot.nodes["/sub/dot2"]?.flags).toEqual({});
    const movedVideo = apply(movedDot, { type: "node/reparent", path: "/v", parent: "/sub" });
    expect(displayHolder(movedVideo, "/sub")).toBe("/sub/v");
  });
});

describe("flattenSubnets removes dots", () => {
  it("re-sources wires through dots and drops them", () => {
    const graph = graphOf(
      { "/v": video, "/dot1": dot, "/dot2": dot, "/f": vfilter, "/g": vfilter },
      [wire("/v", "/dot1"), wire("/dot1", "/dot2"), wire("/dot2", "/f"), wire("/dot1", "/g")],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph).toEqual(graphOf({ "/v": video, "/f": vfilter, "/g": vfilter }, [wire("/v", "/f"), wire("/v", "/g")]));
    expect(flat.replacedBy).toEqual({ "/dot1": "/v", "/dot2": "/v" });
  });

  it("leaves the consumer's input empty when the dot's input is", () => {
    const graph = graphOf({ "/dot1": dot, "/f": vfilter }, [wire("/dot1", "/f")]);
    expect(flattenSubnets(graph, types).graph).toEqual(graphOf({ "/f": vfilter }, []));
  });
});

describe("JSON with a dot", () => {
  it("round-trips as an ordinary node", () => {
    const graph = graphOf({ "/v": displayed(video), "/dot1": dot, "/f": vfilter }, [wire("/v", "/dot1"), wire("/dot1", "/f")]);
    const saved = saveGraph(graph);
    expect(saved.nodes["/dot1"]).toEqual({ type: DOT_TYPE, parms: {} });
    const loaded = loadGraph(JSON.stringify(saved), types);
    expect(loaded).toEqual({ ok: true, graph });
  });
});
