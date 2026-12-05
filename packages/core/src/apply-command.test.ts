import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
import { emptyGraph, type Graph } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";

const types: NodeTypeRegistry = createRegistry([
  {
    type: "test::source::v1",
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [
      { name: "size", type: "string", default: "320x240" },
      { name: "rate", type: "float", default: 25 },
      { name: "count", type: "int", default: 3 },
      { name: "loop", type: "toggle", default: false },
      { name: "mode", type: "menu", default: "a", menuItems: ["a", "b"] },
    ],
  },
  {
    type: "test::filter::v1",
    inputs: [{ accepts: ["video"] }, { accepts: ["video"] }],
    outputs: [{ type: "video" }],
    parms: [],
  },
]);

function mustApply(graph: Graph, command: Command) {
  const result = applyCommand(graph, command, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result;
}

function applyAll(graph: Graph, commands: readonly Command[]): Graph {
  let current = graph;
  for (const command of commands) current = mustApply(current, command).graph;
  return current;
}

function expectInverseRestores(graph: Graph, command: Command) {
  const result = mustApply(graph, command);
  expect(applyAll(result.graph, result.inverse)).toEqual(graph);
}

function errorOf(graph: Graph, command: Command) {
  const result = applyCommand(graph, command, types);
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

/** source1 → filter1, built through commands. */
function chain(): Graph {
  return applyAll(emptyGraph(), [
    { type: "node/create", nodeType: "test::source::v1", parent: "/" },
    { type: "node/create", nodeType: "test::filter::v1", parent: "/" },
    { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } },
  ]);
}

describe("node/create", () => {
  it("names the node from its type and fills every parm from the defaults", () => {
    const result = mustApply(emptyGraph(), {
      type: "node/create",
      nodeType: "test::source::v1",
      parent: "/",
    });
    expect(result.graph.nodes["/source1"]).toEqual({
      type: "test::source::v1",
      parms: { size: "320x240", rate: 25, count: 3, loop: false, mode: "a" },
      flags: {},
    });
    expect(result.events).toEqual([
      { type: "node:created", path: "/source1", nodeType: "test::source::v1" },
    ]);
  });

  it("takes the lowest free number for the next node of the same type", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/" },
      { type: "node/create", nodeType: "test::source::v1", parent: "/" },
    ]);
    expect(Object.keys(graph.nodes).sort()).toEqual(["/source1", "/source2"]);
  });

  it("uses an explicit name, suffixing it when taken", () => {
    const create: Command = { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "src" };
    const once = mustApply(emptyGraph(), create);
    const twice = mustApply(once.graph, create);
    expect(twice.events).toEqual([{ type: "node:created", path: "/src1", nodeType: "test::source::v1" }]);
  });

  it("overrides defaults with given parms", () => {
    const result = mustApply(emptyGraph(), {
      type: "node/create",
      nodeType: "test::source::v1",
      parent: "/",
      parms: { size: "640x480", loop: true },
    });
    expect(result.graph.nodes["/source1"]?.parms).toMatchObject({ size: "640x480", loop: true, rate: 25 });
  });

  it("does not mutate the input graph", () => {
    const graph = emptyGraph();
    mustApply(graph, { type: "node/create", nodeType: "test::source::v1", parent: "/" });
    expect(graph).toEqual(emptyGraph());
  });

  it("is undone by its inverse", () => {
    expectInverseRestores(emptyGraph(), { type: "node/create", nodeType: "test::source::v1", parent: "/" });
    expectInverseRestores(chain(), { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "filter1" });
  });

  it("rejects an unknown node type", () => {
    expect(errorOf(emptyGraph(), { type: "node/create", nodeType: "test::nope::v1", parent: "/" })).toEqual({
      type: "unknown-node-type",
      nodeType: "test::nope::v1",
    });
  });

  it("rejects a missing parent and a parent that is not a network", () => {
    expect(errorOf(emptyGraph(), { type: "node/create", nodeType: "test::source::v1", parent: "/nope" })).toEqual({
      type: "path-not-found",
      path: "/nope",
    });
    expect(errorOf(chain(), { type: "node/create", nodeType: "test::source::v1", parent: "/source1" })).toEqual({
      type: "parent-not-network",
      path: "/source1",
    });
  });

  it("rejects a malformed name", () => {
    expect(errorOf(emptyGraph(), { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "9lives" })).toEqual({
      type: "malformed-name",
      name: "9lives",
    });
  });

  it("rejects an undeclared parm and a value of the wrong kind", () => {
    const create = (parms: Record<string, string | number | boolean>): Command => ({
      type: "node/create",
      nodeType: "test::source::v1",
      parent: "/",
      parms,
    });
    expect(errorOf(emptyGraph(), create({ nope: 1 }))).toEqual({ type: "undeclared-parm", nodeType: "test::source::v1", parm: "nope" });
    expect(errorOf(emptyGraph(), create({ rate: "fast" }))).toEqual({ type: "wrong-parm-kind", parm: "rate", expected: "float" });
    expect(errorOf(emptyGraph(), create({ count: 1.5 }))).toEqual({ type: "wrong-parm-kind", parm: "count", expected: "int" });
    expect(errorOf(emptyGraph(), create({ loop: 1 }))).toEqual({ type: "wrong-parm-kind", parm: "loop", expected: "toggle" });
    expect(errorOf(emptyGraph(), create({ mode: 2 }))).toEqual({ type: "wrong-parm-kind", parm: "mode", expected: "menu" });
  });
});

describe("node/delete", () => {
  it("removes the node and every wire touching it", () => {
    const result = mustApply(chain(), { type: "node/delete", path: "/source1" });
    expect(Object.keys(result.graph.nodes)).toEqual(["/filter1"]);
    expect(result.graph.wires).toEqual([]);
    expect(result.events).toEqual([
      { type: "wire:disconnected", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } },
      { type: "node:deleted", path: "/source1" },
    ]);
  });

  it("is undone by its inverse, wires and parms included", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/", parms: { size: "64x64" } },
      { type: "node/create", nodeType: "test::filter::v1", parent: "/" },
      { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } },
      { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 1 } },
    ]);
    expectInverseRestores(graph, { type: "node/delete", path: "/source1" });
    expectInverseRestores(graph, { type: "node/delete", path: "/filter1" });
  });

  it("rejects a missing path", () => {
    expect(errorOf(emptyGraph(), { type: "node/delete", path: "/nope" })).toEqual({ type: "path-not-found", path: "/nope" });
  });
});

describe("wire/connect", () => {
  it("adds a wire from an output to an input", () => {
    const graph = chain();
    expect(graph.wires).toEqual([{ from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } }]);
  });

  it("emits wire:connected", () => {
    const graph = applyAll(chain(), [{ type: "node/create", nodeType: "test::source::v1", parent: "/" }]);
    const result = mustApply(graph, { type: "wire/connect", from: { node: "/source2", output: 0 }, to: { node: "/filter1", input: 1 } });
    expect(result.events).toEqual([
      { type: "wire:connected", from: { node: "/source2", output: 0 }, to: { node: "/filter1", input: 1 } },
    ]);
  });

  it("replaces the wire already in an occupied input", () => {
    const graph = applyAll(chain(), [{ type: "node/create", nodeType: "test::source::v1", parent: "/" }]);
    const result = mustApply(graph, { type: "wire/connect", from: { node: "/source2", output: 0 }, to: { node: "/filter1", input: 0 } });
    expect(result.graph.wires).toEqual([{ from: { node: "/source2", output: 0 }, to: { node: "/filter1", input: 0 } }]);
    expect(result.events).toEqual([
      { type: "wire:disconnected", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } },
      { type: "wire:connected", from: { node: "/source2", output: 0 }, to: { node: "/filter1", input: 0 } },
    ]);
  });

  it("is undone by its inverse, also when it replaced a wire", () => {
    const graph = applyAll(chain(), [{ type: "node/create", nodeType: "test::source::v1", parent: "/" }]);
    expectInverseRestores(graph, { type: "wire/connect", from: { node: "/source2", output: 0 }, to: { node: "/filter1", input: 1 } });
    expectInverseRestores(graph, { type: "wire/connect", from: { node: "/source2", output: 0 }, to: { node: "/filter1", input: 0 } });
  });

  it("rejects a missing node and a port index out of range", () => {
    expect(errorOf(chain(), { type: "wire/connect", from: { node: "/nope", output: 0 }, to: { node: "/filter1", input: 0 } })).toEqual({
      type: "path-not-found",
      path: "/nope",
    });
    expect(errorOf(chain(), { type: "wire/connect", from: { node: "/source1", output: 1 }, to: { node: "/filter1", input: 0 } })).toEqual({
      type: "port-out-of-range",
      path: "/source1",
      port: "output",
      index: 1,
    });
    expect(errorOf(chain(), { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 2 } })).toEqual({
      type: "port-out-of-range",
      path: "/filter1",
      port: "input",
      index: 2,
    });
  });

  it("rejects a wire into a node whose type is unknown", () => {
    const graph: Graph = { nodes: { ...chain().nodes, "/odd1": { type: "test::nope::v1", parms: {}, flags: {} } }, wires: chain().wires };
    expect(errorOf(graph, { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/odd1", input: 0 } })).toEqual({
      type: "unknown-node-type",
      nodeType: "test::nope::v1",
    });
  });
});

describe("wire/disconnect", () => {
  it("removes the wire into an input", () => {
    const result = mustApply(chain(), { type: "wire/disconnect", to: { node: "/filter1", input: 0 } });
    expect(result.graph.wires).toEqual([]);
    expect(result.events).toEqual([
      { type: "wire:disconnected", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } },
    ]);
  });

  it("is undone by its inverse", () => {
    expectInverseRestores(chain(), { type: "wire/disconnect", to: { node: "/filter1", input: 0 } });
  });

  it("rejects an input with no wire", () => {
    expect(errorOf(chain(), { type: "wire/disconnect", to: { node: "/filter1", input: 1 } })).toEqual({
      type: "no-wire",
      to: { node: "/filter1", input: 1 },
    });
  });
});
