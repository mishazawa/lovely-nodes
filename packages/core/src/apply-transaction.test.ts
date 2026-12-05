import { describe, expect, it } from "vitest";
import { applyTransaction } from "./apply-transaction.js";
import type { Command } from "./command.js";
import { emptyGraph, type Graph } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";

const types: NodeTypeRegistry = createRegistry([
  {
    type: "test::source::v1",
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [{ name: "rate", type: "float", default: 25 }],
  },
  {
    type: "test::filter::v1",
    inputs: [{ accepts: ["video"] }],
    outputs: [{ type: "video" }],
    parms: [],
  },
]);

const buildChain: readonly Command[] = [
  { type: "node/create", nodeType: "test::source::v1", parent: "/" },
  { type: "node/create", nodeType: "test::filter::v1", parent: "/" },
  { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } },
];

function mustApply(graph: Graph, commands: readonly Command[]) {
  const result = applyTransaction(graph, commands, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result;
}

describe("applyTransaction", () => {
  it("applies commands in order, each seeing the previous one's graph", () => {
    const result = mustApply(emptyGraph(), buildChain);
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/filter1", "/source1"]);
    expect(result.graph.wires).toHaveLength(1);
  });

  it("concatenates every command's events in order", () => {
    const result = mustApply(emptyGraph(), buildChain);
    const types = result.events.map((event) => event.type);
    expect(types.filter((type) => type === "node:created")).toHaveLength(2);
    expect(types[types.length - 1]).toBe("wire:connected");
    expect(types.indexOf("wire:connected")).toBeGreaterThan(types.lastIndexOf("node:created"));
  });

  it("returns an inverse that restores the original graph", () => {
    const start = mustApply(emptyGraph(), buildChain).graph;
    const edit: readonly Command[] = [
      { type: "parm/set", path: "/source1", parm: "rate", value: 30 },
      { type: "node/rename", path: "/source1", name: "src" },
      { type: "parm/set", path: "/src", parm: "rate", value: 60 },
      { type: "node/delete", path: "/filter1" },
    ];
    const result = mustApply(start, edit);
    expect(mustApply(result.graph, result.inverse).graph).toEqual(start);
  });

  it("builds the inverse as the commands' inverses in reverse order", () => {
    const start = mustApply(emptyGraph(), buildChain).graph;
    const result = mustApply(start, [
      { type: "parm/set", path: "/source1", parm: "rate", value: 30 },
      { type: "parm/set", path: "/source1", parm: "rate", value: 60 },
    ]);
    expect(result.inverse).toEqual([
      { type: "parm/set", path: "/source1", parm: "rate", value: 30 },
      { type: "parm/set", path: "/source1", parm: "rate", value: 25 },
    ]);
  });

  it("is all-or-nothing: a failing command returns its error and no graph or events", () => {
    const start = mustApply(emptyGraph(), buildChain).graph;
    const result = applyTransaction(
      start,
      [
        { type: "parm/set", path: "/source1", parm: "rate", value: 30 },
        { type: "node/delete", path: "/missing" },
      ],
      types,
    );
    expect(result).toEqual({ ok: false, error: { type: "path-not-found", path: "/missing" } });
    expect(start.nodes["/source1"]?.parms["rate"]).toBe(25);
  });

  it("treats an empty transaction as a successful no-op", () => {
    const start = emptyGraph();
    const result = mustApply(start, []);
    expect(result.graph).toBe(start);
    expect(result.inverse).toEqual([]);
    expect(result.events).toEqual([]);
  });
});
