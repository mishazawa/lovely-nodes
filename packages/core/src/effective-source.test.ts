import { describe, expect, it } from "vitest";
import { effectiveSource, forwardedSource } from "./effective-source.js";
import type { Graph, GraphNode, Wire } from "./graph.js";
import { createRegistry } from "./node-type.js";
import { BEGIN, END, META, VIDEO, blockGraph, blockNode, blockTypes } from "./test/block-types.js";

function node(flags: GraphNode["flags"] = {}): GraphNode {
  return { type: "test::filter::v1", parms: {}, flags };
}

function wire(from: string, to: string, input = 0, output = 0): Wire {
  return { from: { node: from, output }, to: { node: to, input } };
}

describe("effectiveSource", () => {
  it("is the output wired into the input", () => {
    const graph: Graph = { nodes: { "/a": node(), "/b": node() }, wires: [wire("/a", "/b")] };
    expect(effectiveSource(graph, { node: "/b", input: 0 })).toEqual({ node: "/a", output: 0 });
  });

  it("is undefined for an unwired input", () => {
    const graph: Graph = { nodes: { "/b": node() }, wires: [] };
    expect(effectiveSource(graph, { node: "/b", input: 0 })).toBeUndefined();
  });

  it("follows a chain of bypassed nodes through their input 0", () => {
    const graph: Graph = {
      nodes: { "/a": node(), "/b": node({ bypass: true }), "/c": node({ bypass: true }), "/d": node() },
      wires: [wire("/a", "/b"), wire("/b", "/c"), wire("/c", "/d", 1)],
    };
    expect(effectiveSource(graph, { node: "/d", input: 1 })).toEqual({ node: "/a", output: 0 });
  });

  it("ignores a bypassed node's other inputs", () => {
    const graph: Graph = {
      nodes: { "/a": node(), "/b": node({ bypass: true }), "/c": node() },
      wires: [wire("/a", "/b", 1), wire("/b", "/c")],
    };
    expect(effectiveSource(graph, { node: "/c", input: 0 })).toBeUndefined();
  });

  it("is undefined when a bypassed node's input 0 is empty", () => {
    const graph: Graph = {
      nodes: { "/b": node({ bypass: true }), "/c": node() },
      wires: [wire("/b", "/c")],
    };
    expect(effectiveSource(graph, { node: "/c", input: 0 })).toBeUndefined();
  });

  it("stops on a loop of bypassed nodes instead of running forever", () => {
    const graph: Graph = {
      nodes: { "/a": node({ bypass: true }), "/b": node({ bypass: true }), "/c": node() },
      wires: [wire("/b", "/a"), wire("/a", "/b"), wire("/b", "/c")],
    };
    expect(effectiveSource(graph, { node: "/c", input: 0 })).toBeUndefined();
  });
});

describe("forwardedSource through blocks (ADR 0030)", () => {
  const types = createRegistry(blockTypes);
  const graph = blockGraph(
    { "/src": blockNode(VIDEO), "/begin": blockNode(BEGIN), "/end": blockNode(END), "/meta": blockNode(META), "/lonely": blockNode(END) },
    [wire("/src", "/begin"), wire("/begin", "/end")],
  );

  it("passes a begin's or end's * output through to what reaches its input 0, given the types", () => {
    expect(forwardedSource(graph, { node: "/end", output: 0 }, types)).toEqual({ node: "/src", output: 0 });
    expect(forwardedSource(graph, { node: "/begin", output: 0 }, types)).toEqual({ node: "/src", output: 0 });
    expect(forwardedSource(graph, { node: "/lonely", output: 0 }, types)).toBeUndefined();
  });

  it("stops at a meta's typed output, and at a begin without the types", () => {
    expect(forwardedSource(graph, { node: "/meta", output: 0 }, types)).toEqual({ node: "/meta", output: 0 });
    expect(forwardedSource(graph, { node: "/end", output: 0 })).toEqual({ node: "/end", output: 0 });
  });
});
