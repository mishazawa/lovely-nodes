import { describe, expect, it } from "vitest";
import { flattenSubnets } from "./flatten-subnets.js";
import type { Graph, GraphNode, Wire } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, SUBNET_TYPE, coreNodeTypes } from "./subnet.js";
import { compareWires } from "./wires.js";

const types: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  { type: "test::src::v1", inputs: [], outputs: [{ type: "video" }, { type: "audio" }], parms: [] },
  { type: "test::filter::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
  { type: "test::merge::v1", inputs: [], multiInput: { accepts: ["video"] }, outputs: [{ type: "video" }], parms: [] },
]);

const src: GraphNode = { type: "test::src::v1", parms: {}, flags: {} };
const filter: GraphNode = { type: "test::filter::v1", parms: {}, flags: {} };
const merge: GraphNode = { type: "test::merge::v1", parms: {}, flags: {} };
const displayed = (node: GraphNode): GraphNode => ({ ...node, flags: { display: true } });

function subnet(parms: Record<string, number> = {}, flags: GraphNode["flags"] = {}): GraphNode {
  return { type: SUBNET_TYPE, parms, flags };
}

function subnetInput(input: number): GraphNode {
  return { type: SUBNET_INPUT_TYPE, parms: { input }, flags: {} };
}

function subnetOutput(output: number): GraphNode {
  return { type: SUBNET_OUTPUT_TYPE, parms: { output }, flags: {} };
}

function wire(from: string, to: string, input = 0, output = 0): Wire {
  return { from: { node: from, output }, to: { node: to, input } };
}

function graphOf(nodes: Readonly<Record<string, GraphNode>>, wires: readonly Wire[]): Graph {
  return { nodes, wires: [...wires].sort(compareWires) };
}

describe("flattenSubnets", () => {
  it("returns the same graph when there is no subnet", () => {
    const graph = graphOf({ "/src": src, "/f": filter }, [wire("/src", "/f")]);
    expect(flattenSubnets(graph, types)).toEqual({ graph, origins: {}, replacedBy: {} });
    expect(flattenSubnets(graph, types).graph).toBe(graph);
  });

  it("wires a chain split across a subnet boundary like the flat chain", () => {
    // src → /sub[in1 → a → out1] → b
    const graph = graphOf(
      {
        "/src": src,
        "/sub": subnet(),
        "/sub/in1": subnetInput(1),
        "/sub/a": filter,
        "/sub/out1": subnetOutput(1),
        "/b": filter,
      },
      [wire("/src", "/sub"), wire("/sub/in1", "/sub/a"), wire("/sub/a", "/sub/out1"), wire("/sub", "/b")],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph).toEqual(graphOf({ "/src": src, "/sub/a": filter, "/b": filter }, [wire("/src", "/sub/a"), wire("/sub/a", "/b")]));
    expect(flat.origins).toEqual({});
    expect(flat.replacedBy).toEqual({ "/sub": "/sub/a" });
  });

  it("crosses subnets nested two deep, in and out", () => {
    // src → /outer[in1 → /outer/inner[in1 → a → out1] → b → out1] → c
    const graph = graphOf(
      {
        "/src": src,
        "/outer": subnet(),
        "/outer/in1": subnetInput(1),
        "/outer/inner": subnet(),
        "/outer/inner/in1": subnetInput(1),
        "/outer/inner/a": filter,
        "/outer/inner/out1": subnetOutput(1),
        "/outer/b": filter,
        "/outer/out1": subnetOutput(1),
        "/c": filter,
      },
      [
        wire("/src", "/outer"),
        wire("/outer/in1", "/outer/inner"),
        wire("/outer/inner/in1", "/outer/inner/a"),
        wire("/outer/inner/a", "/outer/inner/out1"),
        wire("/outer/inner", "/outer/b"),
        wire("/outer/b", "/outer/out1"),
        wire("/outer", "/c"),
      ],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph).toEqual(
      graphOf({ "/src": src, "/outer/inner/a": filter, "/outer/b": filter, "/c": filter }, [
        wire("/src", "/outer/inner/a"),
        wire("/outer/inner/a", "/outer/b"),
        wire("/outer/b", "/c"),
      ]),
    );
    expect(flat.replacedBy).toEqual({ "/outer": "/outer/b", "/outer/inner": "/outer/inner/a" });
  });

  it("gives each subnet output what feeds its own subnet_output, any output of the inner node", () => {
    // /sub[s.0 → a → out1; s.1 → out2]; subnet output 0 → v, output 1 → m
    const graph = graphOf(
      {
        "/sub": subnet({ outputs: 2 }),
        "/sub/s": src,
        "/sub/a": filter,
        "/sub/out1": subnetOutput(1),
        "/sub/out2": subnetOutput(2),
        "/v": filter,
        "/m": merge,
      },
      [
        wire("/sub/s", "/sub/a"),
        wire("/sub/a", "/sub/out1"),
        wire("/sub/s", "/sub/out2", 0, 1),
        wire("/sub", "/v", 0, 0),
        wire("/sub", "/m", 0, 1),
      ],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph.wires).toEqual(graphOf({}, [wire("/sub/s", "/sub/a"), wire("/sub/a", "/v"), wire("/sub/s", "/m", 0, 1)]).wires);
    expect(Object.keys(flat.graph.nodes).sort()).toEqual(["/m", "/sub/a", "/sub/s", "/v"]);
  });

  it("falls back to the inner display node for output 1 without a subnet_output", () => {
    const graph = graphOf({ "/sub": subnet(), "/sub/s": src, "/sub/a": displayed(filter), "/b": filter }, [
      wire("/sub/s", "/sub/a"),
      wire("/sub", "/b"),
    ]);
    const flat = flattenSubnets(graph, types);
    expect(flat.graph.wires).toEqual([wire("/sub/a", "/b"), wire("/sub/s", "/sub/a")]);
    expect(flat.replacedBy).toEqual({ "/sub": "/sub/a" });
  });

  it("lists no stand-in for a subnet whose output 1 is another output than 0 of a node", () => {
    const graph = graphOf({ "/sub": subnet(), "/sub/s": src, "/sub/out1": subnetOutput(1), "/m": merge }, [
      wire("/sub/s", "/sub/out1", 0, 1),
      wire("/sub", "/m"),
    ]);
    const flat = flattenSubnets(graph, types);
    expect(flat.graph.wires).toEqual([wire("/sub/s", "/m", 0, 1)]);
    expect(flat.replacedBy).toEqual({});
  });

  it("leaves an input fed by an unwired subnet input empty", () => {
    // /sub[in1 → a; in2 → b], only input 2 is wired outside.
    const graph = graphOf(
      {
        "/src": src,
        "/sub": subnet(),
        "/sub/in1": subnetInput(1),
        "/sub/in2": subnetInput(2),
        "/sub/a": filter,
        "/sub/b": filter,
      },
      [wire("/src", "/sub", 1), wire("/sub/in1", "/sub/a"), wire("/sub/in2", "/sub/b")],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph.wires).toEqual([wire("/src", "/sub/b")]);
  });

  it("compacts a multi-input that loses a wire fed by nothing", () => {
    // m's inputs: 0 ← src, 1 ← /sub (unwired input), 2 ← src2
    const graph = graphOf(
      {
        "/src": src,
        "/src2": src,
        "/sub": subnet(),
        "/sub/in1": subnetInput(1),
        "/sub/out1": subnetOutput(1),
        "/m": merge,
      },
      [wire("/sub/in1", "/sub/out1"), wire("/src", "/m", 0), wire("/sub", "/m", 1), wire("/src2", "/m", 2)],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph.wires).toEqual([wire("/src", "/m", 0), wire("/src2", "/m", 1)]);
    expect(flat.replacedBy).toEqual({});
  });

  it("forwards a bypassed subnet's first input and keeps the unused inner nodes", () => {
    const graph = graphOf(
      {
        "/src": src,
        "/sub": subnet({}, { bypass: true }),
        "/sub/in1": subnetInput(1),
        "/sub/a": filter,
        "/sub/out1": subnetOutput(1),
        "/b": filter,
      },
      [wire("/src", "/sub"), wire("/sub/in1", "/sub/a"), wire("/sub/a", "/sub/out1"), wire("/sub", "/b")],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph.wires).toEqual([wire("/src", "/b"), wire("/src", "/sub/a")]);
    expect(flat.replacedBy).toEqual({ "/sub": "/src" });
  });

  it("keeps a bypassed inner node, wired straight to the outer source", () => {
    const bypassed: GraphNode = { ...filter, flags: { bypass: true } };
    const graph = graphOf(
      { "/src": src, "/sub": subnet(), "/sub/in1": subnetInput(1), "/sub/a": bypassed, "/sub/out1": subnetOutput(1), "/b": filter },
      [wire("/src", "/sub"), wire("/sub/in1", "/sub/a"), wire("/sub/a", "/sub/out1"), wire("/sub", "/b")],
    );
    const flat = flattenSubnets(graph, types);
    expect(flat.graph.nodes["/sub/a"]).toBe(bypassed);
    expect(flat.graph.wires).toEqual([wire("/sub/a", "/b"), wire("/src", "/sub/a")]);
  });

  it("does not change its input", () => {
    const graph = graphOf({ "/src": src, "/sub": subnet(), "/sub/in1": subnetInput(1), "/sub/out1": subnetOutput(1), "/b": filter }, [
      wire("/src", "/sub"),
      wire("/sub/in1", "/sub/out1"),
      wire("/sub", "/b"),
    ]);
    const copy = structuredClone(graph);
    const flat = flattenSubnets(graph, types);
    expect(graph).toEqual(copy);
    expect(flat.graph.wires).toEqual([wire("/src", "/b")]);
    expect(flat.replacedBy).toEqual({ "/sub": "/src" });
  });
});
