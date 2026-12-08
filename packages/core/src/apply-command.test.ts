import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
import { emptyGraph, type Graph } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { compareWires } from "./wires.js";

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
      flags: { display: true },
    });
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

  it("rejects a malformed name of every kind", () => {
    for (const name of ["", "a-b", "a/b", "a b", "1"]) {
      expect(errorOf(emptyGraph(), { type: "node/create", nodeType: "test::source::v1", parent: "/", name })).toEqual({
        type: "malformed-name",
        name,
      });
    }
  });

  it("suffixes a taken explicit name with the lowest free number", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "src" },
      { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "src2" },
    ]);
    const result = mustApply(graph, { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "src" });
    expect(result.events[0]).toEqual({ type: "node:created", path: "/src1", nodeType: "test::source::v1" });
    const again = mustApply(result.graph, { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "src" });
    expect(again.events[0]).toEqual({ type: "node:created", path: "/src3", nodeType: "test::source::v1" });
  });

  it("replaces the trailing digits of a taken explicit name with the lowest free number", () => {
    const create = (name: string): Command => ({ type: "node/create", nodeType: "test::source::v1", parent: "/", name });
    const one = mustApply(emptyGraph(), create("node1"));
    const two = mustApply(one.graph, create("node1"));
    expect(two.events[0]).toEqual({ type: "node:created", path: "/node2", nodeType: "test::source::v1" });
    const three = mustApply(two.graph, create("node1"));
    expect(three.events[0]).toEqual({ type: "node:created", path: "/node3", nodeType: "test::source::v1" });
    const seven = mustApply(three.graph, create("node7"));
    expect(seven.events[0]).toEqual({ type: "node:created", path: "/node7", nodeType: "test::source::v1" });
    const plain = mustApply(mustApply(emptyGraph(), create("node")).graph, create("node"));
    expect(plain.events[0]).toEqual({ type: "node:created", path: "/node1", nodeType: "test::source::v1" });
    expectInverseRestores(two.graph, create("node1"));
  });

  it("gives display to the first node in a network", () => {
    const result = mustApply(emptyGraph(), { type: "node/create", nodeType: "test::source::v1", parent: "/" });
    expect(result.graph.nodes["/source1"]?.flags).toEqual({ display: true });
    expect(result.events).toEqual([
      { type: "node:created", path: "/source1", nodeType: "test::source::v1" },
      { type: "flag:changed", path: "/source1", flag: "display", value: true },
    ]);
  });

  it("leaves display where it is when the network already has nodes", () => {
    const graph = chain();
    expect(graph.nodes["/source1"]?.flags).toEqual({ display: true });
    expect(graph.nodes["/filter1"]?.flags).toEqual({});
  });

  it("takes display from the sibling that held it when flags.display is given", () => {
    const result = mustApply(chain(), {
      type: "node/create",
      nodeType: "test::filter::v1",
      parent: "/",
      flags: { display: true },
    });
    expect(result.graph.nodes["/filter2"]?.flags).toEqual({ display: true });
    expect(result.graph.nodes["/source1"]?.flags).toEqual({});
    expect(result.events).toEqual([
      { type: "node:created", path: "/filter2", nodeType: "test::filter::v1" },
      { type: "flag:changed", path: "/source1", flag: "display", value: false },
      { type: "flag:changed", path: "/filter2", flag: "display", value: true },
    ]);
  });

  it("starts the node bypassed when flags.bypass is given", () => {
    const result = mustApply(chain(), { type: "node/create", nodeType: "test::filter::v1", parent: "/", flags: { bypass: true } });
    expect(result.graph.nodes["/filter2"]?.flags).toEqual({ bypass: true });
    expect(result.events).toEqual([
      { type: "node:created", path: "/filter2", nodeType: "test::filter::v1" },
      { type: "flag:changed", path: "/filter2", flag: "bypass", value: true },
    ]);
  });

  it("starts the node templated and locked when those flags are given", () => {
    const result = mustApply(chain(), {
      type: "node/create",
      nodeType: "test::filter::v1",
      parent: "/",
      flags: { lock: true, template: true },
    });
    expect(result.graph.nodes["/filter2"]?.flags).toEqual({ template: true, lock: true });
    expect(result.events).toEqual([
      { type: "node:created", path: "/filter2", nodeType: "test::filter::v1" },
      { type: "flag:changed", path: "/filter2", flag: "template", value: true },
      { type: "flag:changed", path: "/filter2", flag: "lock", value: true },
    ]);
    expectInverseRestores(chain(), { type: "node/create", nodeType: "test::filter::v1", parent: "/", flags: { template: true, lock: true } });
  });

  it("is undone by its inverse when it took display or set flags", () => {
    expectInverseRestores(chain(), { type: "node/create", nodeType: "test::filter::v1", parent: "/", flags: { display: true } });
    expectInverseRestores(chain(), { type: "node/create", nodeType: "test::filter::v1", parent: "/", flags: { bypass: true } });
    expectInverseRestores(emptyGraph(), {
      type: "node/create",
      nodeType: "test::source::v1",
      parent: "/",
      name: "src",
      parms: { count: 7 },
      flags: { display: true, bypass: true },
    });
    // The previous holder is not the first sibling by name, so deleting alone would not restore it.
    const graph = applyAll(chain(), [{ type: "flag/set", path: "/filter1", flag: "display", value: true }]);
    expectInverseRestores(graph, { type: "node/create", nodeType: "test::source::v1", parent: "/", flags: { display: true } });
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
      { type: "flag:changed", path: "/filter1", flag: "display", value: true },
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

  it("moves display to the node wired into the deleted node's input 0", () => {
    // aaa would be first by name, but the wire into input 0 wins.
    const graph = applyAll(chain(), [
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "aaa" },
      { type: "flag/set", path: "/filter1", flag: "display", value: true },
    ]);
    const result = mustApply(graph, { type: "node/delete", path: "/filter1" });
    expect(result.graph.nodes["/source1"]?.flags).toEqual({ display: true });
    expect(result.graph.nodes["/aaa"]?.flags).toEqual({});
    expect(result.events).toEqual([
      { type: "wire:disconnected", from: { node: "/source1", output: 0 }, to: { node: "/filter1", input: 0 } },
      { type: "node:deleted", path: "/filter1" },
      { type: "flag:changed", path: "/source1", flag: "display", value: true },
    ]);
    expectInverseRestores(graph, { type: "node/delete", path: "/filter1" });
  });

  it("moves display to the first remaining sibling by name when input 0 is empty", () => {
    const graph = applyAll(chain(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "zzz" },
      { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "bbb" },
      { type: "wire/connect", from: { node: "/zzz", output: 0 }, to: { node: "/filter1", input: 1 } },
    ]);
    // source1 holds display and has no inputs.
    const result = mustApply(graph, { type: "node/delete", path: "/source1" });
    expect(result.graph.nodes["/bbb"]?.flags).toEqual({ display: true });
    expect(result.events.at(-1)).toEqual({ type: "flag:changed", path: "/bbb", flag: "display", value: true });
    expectInverseRestores(graph, { type: "node/delete", path: "/source1" });
  });

  it("leaves display alone when the deleted node did not hold it", () => {
    const result = mustApply(chain(), { type: "node/delete", path: "/filter1" });
    expect(result.graph.nodes["/source1"]?.flags).toEqual({ display: true });
    expect(result.events.some((event) => event.type === "flag:changed")).toBe(false);
  });

  it("empties the network when the last node is deleted, and the inverse brings it back", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/", flags: { bypass: true } },
    ]);
    const result = mustApply(graph, { type: "node/delete", path: "/source1" });
    expect(result.graph).toEqual(emptyGraph());
    expect(result.events).toEqual([{ type: "node:deleted", path: "/source1" }]);
    expectInverseRestores(graph, { type: "node/delete", path: "/source1" });
  });

  it("is undone by its inverse for a bypassed node with changed parms", () => {
    const graph = applyAll(chain(), [
      { type: "flag/set", path: "/filter1", flag: "bypass", value: true },
      { type: "parm/set", path: "/source1", parm: "mode", value: "b" },
    ]);
    expectInverseRestores(graph, { type: "node/delete", path: "/filter1" });
    expectInverseRestores(graph, { type: "node/delete", path: "/source1" });
  });

  it("is undone by its inverse for a node holding expressions", () => {
    const graph = applyAll(chain(), [
      { type: "parm/set", path: "/source1", parm: "mode", value: { expr: "(ch ../filter1/x)" } },
      { type: "parm/set", path: "/source1", parm: "rate", value: { expr: "30" } },
    ]);
    expectInverseRestores(graph, { type: "node/delete", path: "/source1" });
  });

  it("rejects a missing path", () => {
    expect(errorOf(emptyGraph(), { type: "node/delete", path: "/nope" })).toEqual({ type: "path-not-found", path: "/nope" });
  });
});

describe("parm/set", () => {
  it("refuses a button, which holds no value, and node/create refuses one too", () => {
    const withButton = createRegistry([{ type: "test::cache::v1", inputs: [], outputs: [], parms: [{ name: "save", type: "button" }] }]);
    const created = applyCommand(emptyGraph(), { type: "node/create", parent: "/", nodeType: "test::cache::v1", name: "cache1" }, withButton);
    expect(created.ok && created.graph.nodes["/cache1"]?.parms).toEqual({});
    if (!created.ok) return;
    expect(applyCommand(created.graph, { type: "parm/set", path: "/cache1", parm: "save", value: true }, withButton)).toEqual({
      ok: false,
      error: { type: "parm-is-button", parm: "save" },
    });
    const withValue = applyCommand(emptyGraph(), { type: "node/create", parent: "/", nodeType: "test::cache::v1", parms: { save: 1 } }, withButton);
    expect(withValue).toEqual({ ok: false, error: { type: "parm-is-button", parm: "save" } });
  });

  it("sets a parm and reports the previous value", () => {
    const result = mustApply(chain(), { type: "parm/set", path: "/source1", parm: "rate", value: 30 });
    expect(result.graph.nodes["/source1"]?.parms["rate"]).toBe(30);
    expect(result.events).toEqual([{ type: "parm:changed", path: "/source1", parm: "rate", value: 30, previous: 25 }]);
  });

  it("shares every untouched node with the input graph", () => {
    const graph = chain();
    const result = mustApply(graph, { type: "parm/set", path: "/source1", parm: "rate", value: 30 });
    expect(result.graph.nodes["/filter1"]).toBe(graph.nodes["/filter1"]);
    expect(result.graph.wires).toBe(graph.wires);
    expect(graph.nodes["/source1"]?.parms["rate"]).toBe(25);
  });

  it("is undone by its inverse for every parm kind", () => {
    const graph = chain();
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "size", value: "1x1" });
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "rate", value: 29.97 });
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "count", value: 9 });
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "loop", value: true });
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "mode", value: "b" });
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "rate", value: 25 });
  });

  it("sets an expression on a parm of every kind, and its inverse restores the plain value", () => {
    const graph = chain();
    for (const parm of ["size", "rate", "count", "loop", "mode"]) {
      const command: Command = { type: "parm/set", path: "/source1", parm, value: { expr: "(* 2 (ch ../a/x))" } };
      const result = mustApply(graph, command);
      expect(result.graph.nodes["/source1"]?.parms[parm]).toEqual({ expr: "(* 2 (ch ../a/x))" });
      expectInverseRestores(graph, command);
    }
  });

  it("replaces an expression with a plain value, and its inverse brings the expression back", () => {
    const graph = applyAll(chain(), [{ type: "parm/set", path: "/source1", parm: "count", value: { expr: "" } }]);
    const result = mustApply(graph, { type: "parm/set", path: "/source1", parm: "count", value: 4 });
    expect(result.events).toEqual([
      { type: "parm:changed", path: "/source1", parm: "count", value: 4, previous: { expr: "" } },
    ]);
    expect(result.inverse).toEqual([{ type: "parm/set", path: "/source1", parm: "count", value: { expr: "" } }]);
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "count", value: 4 });
  });

  it("rejects a missing path", () => {
    expect(errorOf(chain(), { type: "parm/set", path: "/nope", parm: "rate", value: 1 })).toEqual({ type: "path-not-found", path: "/nope" });
  });

  it("rejects a parm a node of unknown type does not hold", () => {
    const graph: Graph = { nodes: { ...chain().nodes, "/odd1": { type: "test::nope::v1", parms: {}, flags: {} } }, wires: chain().wires };
    expect(errorOf(graph, { type: "parm/set", path: "/odd1", parm: "x", value: 1 })).toEqual({
      type: "unknown-node-type",
      nodeType: "test::nope::v1",
    });
  });

  it("sets a parm a node of unknown type holds, to a value of any kind, and its inverse restores it", () => {
    const graph: Graph = {
      nodes: { ...chain().nodes, "/odd1": { type: "test::nope::v1", parms: { x: 1 }, flags: {} } },
      wires: chain().wires,
    };
    const result = mustApply(graph, { type: "parm/set", path: "/odd1", parm: "x", value: { expr: "(ch ../source1/rate)" } });
    expect(result.graph.nodes["/odd1"]?.parms["x"]).toEqual({ expr: "(ch ../source1/rate)" });
    expect(result.inverse).toEqual([{ type: "parm/set", path: "/odd1", parm: "x", value: 1 }]);
    expect(result.events).toEqual([
      { type: "parm:changed", path: "/odd1", parm: "x", value: { expr: "(ch ../source1/rate)" }, previous: 1 },
    ]);
    expectInverseRestores(graph, { type: "parm/set", path: "/odd1", parm: "x", value: "text" });
  });

  it("sets an undeclared parm the node holds (kept from a file), to a value of any kind", () => {
    const source = chain().nodes["/source1"];
    if (source === undefined) throw new Error("no source1");
    const graph: Graph = {
      nodes: { ...chain().nodes, "/source1": { ...source, parms: { ...source.parms, extra: "kept" } } },
      wires: chain().wires,
    };
    const result = mustApply(graph, { type: "parm/set", path: "/source1", parm: "extra", value: 3 });
    expect(result.graph.nodes["/source1"]?.parms["extra"]).toBe(3);
    expectInverseRestores(graph, { type: "parm/set", path: "/source1", parm: "extra", value: { expr: "x" } });
  });

  it("rejects an undeclared parm and a value of the wrong kind", () => {
    expect(errorOf(chain(), { type: "parm/set", path: "/source1", parm: "nope", value: 1 })).toEqual({
      type: "undeclared-parm",
      nodeType: "test::source::v1",
      parm: "nope",
    });
    expect(errorOf(chain(), { type: "parm/set", path: "/source1", parm: "rate", value: "fast" })).toEqual({
      type: "wrong-parm-kind",
      parm: "rate",
      expected: "float",
    });
    expect(errorOf(chain(), { type: "parm/set", path: "/source1", parm: "count", value: 2.5 })).toEqual({
      type: "wrong-parm-kind",
      parm: "count",
      expected: "int",
    });
    expect(errorOf(chain(), { type: "parm/set", path: "/source1", parm: "loop", value: 0 })).toEqual({
      type: "wrong-parm-kind",
      parm: "loop",
      expected: "toggle",
    });
    expect(errorOf(chain(), { type: "parm/set", path: "/source1", parm: "size", value: false })).toEqual({
      type: "wrong-parm-kind",
      parm: "size",
      expected: "string",
    });
  });
});

describe("flag/set", () => {
  it("moves display to the node and clears it on its siblings", () => {
    const result = mustApply(chain(), { type: "flag/set", path: "/filter1", flag: "display", value: true });
    expect(result.graph.nodes["/filter1"]?.flags).toEqual({ display: true });
    expect(result.graph.nodes["/source1"]?.flags).toEqual({});
    expect(result.events).toEqual([
      { type: "flag:changed", path: "/source1", flag: "display", value: false },
      { type: "flag:changed", path: "/filter1", flag: "display", value: true },
    ]);
  });

  it("changes nothing when the node already holds display", () => {
    const graph = chain();
    const result = mustApply(graph, { type: "flag/set", path: "/source1", flag: "display", value: true });
    expect(result.graph).toEqual(graph);
    expect(result.events).toEqual([]);
    expectInverseRestores(graph, { type: "flag/set", path: "/source1", flag: "display", value: true });
  });

  it("sets and clears bypass", () => {
    const on = mustApply(chain(), { type: "flag/set", path: "/filter1", flag: "bypass", value: true });
    expect(on.graph.nodes["/filter1"]?.flags).toEqual({ bypass: true });
    expect(on.events).toEqual([{ type: "flag:changed", path: "/filter1", flag: "bypass", value: true }]);
    const off = mustApply(on.graph, { type: "flag/set", path: "/filter1", flag: "bypass", value: false });
    expect(off.graph.nodes["/filter1"]?.flags).toEqual({});
    expect(off.events).toEqual([{ type: "flag:changed", path: "/filter1", flag: "bypass", value: false }]);
  });

  it("sets and clears template and lock on any number of nodes, as marks with no other effect", () => {
    for (const flag of ["template", "lock"] as const) {
      const graph = applyAll(chain(), [
        { type: "flag/set", path: "/source1", flag, value: true },
        { type: "flag/set", path: "/filter1", flag, value: true },
      ]);
      expect(graph.nodes["/source1"]?.flags).toEqual({ display: true, [flag]: true });
      expect(graph.nodes["/filter1"]?.flags).toEqual({ [flag]: true });
      expect(graph.wires).toEqual(chain().wires);
      const off = mustApply(graph, { type: "flag/set", path: "/filter1", flag, value: false });
      expect(off.events).toEqual([{ type: "flag:changed", path: "/filter1", flag, value: false }]);
      expectInverseRestores(graph, { type: "flag/set", path: "/filter1", flag, value: false });
    }
  });

  it("keeps the other flag when one changes", () => {
    const graph = applyAll(chain(), [{ type: "flag/set", path: "/source1", flag: "bypass", value: true }]);
    expect(graph.nodes["/source1"]?.flags).toEqual({ display: true, bypass: true });
  });

  it("changes nothing when bypass already has the value", () => {
    const result = mustApply(chain(), { type: "flag/set", path: "/filter1", flag: "bypass", value: false });
    expect(result.graph).toEqual(chain());
    expect(result.events).toEqual([]);
  });

  it("is undone by its inverse", () => {
    const graph = applyAll(chain(), [{ type: "flag/set", path: "/source1", flag: "bypass", value: true }]);
    expectInverseRestores(graph, { type: "flag/set", path: "/filter1", flag: "display", value: true });
    expectInverseRestores(graph, { type: "flag/set", path: "/filter1", flag: "bypass", value: true });
    expectInverseRestores(graph, { type: "flag/set", path: "/source1", flag: "bypass", value: false });
    expectInverseRestores(graph, { type: "flag/set", path: "/filter1", flag: "bypass", value: false });
  });

  it("rejects clearing display", () => {
    expect(errorOf(chain(), { type: "flag/set", path: "/source1", flag: "display", value: false })).toEqual({
      type: "display-cannot-be-cleared",
      path: "/source1",
    });
    expect(errorOf(chain(), { type: "flag/set", path: "/filter1", flag: "display", value: false })).toEqual({
      type: "display-cannot-be-cleared",
      path: "/filter1",
    });
  });

  it("rejects a missing path", () => {
    expect(errorOf(chain(), { type: "flag/set", path: "/nope", flag: "bypass", value: true })).toEqual({
      type: "path-not-found",
      path: "/nope",
    });
  });
});

describe("errors", () => {
  it("leave the input graph untouched and never throw", () => {
    const graph = chain();
    const before = structuredClone(graph);
    const bad: Command[] = [
      { type: "node/create", nodeType: "test::nope::v1", parent: "/" },
      { type: "node/delete", path: "/nope" },
      { type: "parm/set", path: "/source1", parm: "rate", value: "x" },
      { type: "flag/set", path: "/source1", flag: "display", value: false },
      { type: "node/rename", path: "/source1", name: "1bad" },
      { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/filter1", input: 1 } },
    ];
    for (const command of bad) expect(applyCommand(graph, command, types).ok).toBe(false);
    expect(graph).toEqual(before);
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

  it("rejects a wire from a node to itself as a loop", () => {
    expect(errorOf(chain(), { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/filter1", input: 1 } })).toEqual({
      type: "wire-loop",
      from: { node: "/filter1", output: 0 },
      to: { node: "/filter1", input: 1 },
    });
  });

  it("rejects a wire that would close a loop through other nodes", () => {
    const graph = applyAll(chain(), [
      { type: "node/create", nodeType: "test::filter::v1", parent: "/" },
      { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/filter2", input: 0 } },
    ]);
    expect(errorOf(graph, { type: "wire/connect", from: { node: "/filter2", output: 0 }, to: { node: "/filter1", input: 1 } })).toEqual({
      type: "wire-loop",
      from: { node: "/filter2", output: 0 },
      to: { node: "/filter1", input: 1 },
    });
  });

  it("rejects a loop even when the wire would replace one in an occupied input", () => {
    const graph = applyAll(chain(), [
      { type: "node/create", nodeType: "test::filter::v1", parent: "/" },
      { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/filter2", input: 0 } },
    ]);
    expect(errorOf(graph, { type: "wire/connect", from: { node: "/filter2", output: 0 }, to: { node: "/filter1", input: 0 } }).type).toBe(
      "wire-loop",
    );
  });

  it("rejects a wire between networks", () => {
    const filter = { type: "test::filter::v1", parms: {}, flags: {} };
    const graph: Graph = {
      nodes: { ...chain().nodes, "/filter1/inner1": filter },
      wires: chain().wires,
    };
    expect(errorOf(graph, { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter1/inner1", input: 0 } })).toEqual({
      type: "wire-across-networks",
      from: { node: "/source1", output: 0 },
      to: { node: "/filter1/inner1", input: 0 },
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

/** source1 → filter1 → filter2, with filter2 holding display. */
function longChain(): Graph {
  return applyAll(chain(), [
    { type: "node/create", nodeType: "test::filter::v1", parent: "/", flags: { display: true } },
    { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/filter2", input: 0 } },
  ]);
}

describe("node/rename", () => {
  it("re-keys the node, keeping its type, parms and flags", () => {
    const graph = longChain();
    const result = mustApply(graph, { type: "node/rename", path: "/filter2", name: "out" });
    expect(result.graph.nodes["/filter2"]).toBeUndefined();
    expect(result.graph.nodes["/out"]).toEqual(graph.nodes["/filter2"]);
    expect(result.events).toEqual([{ type: "node:renamed", renames: [{ from: "/filter2", to: "/out" }] }]);
  });

  it("rewrites every wire at either end of the node and keeps wires sorted", () => {
    const result = mustApply(longChain(), { type: "node/rename", path: "/filter1", name: "zz" });
    expect(result.graph.wires).toEqual([
      { from: { node: "/zz", output: 0 }, to: { node: "/filter2", input: 0 } },
      { from: { node: "/source1", output: 0 }, to: { node: "/zz", input: 0 } },
    ]);
  });

  it("is undone by its inverse for a node with wires on both sides", () => {
    expectInverseRestores(longChain(), { type: "node/rename", path: "/filter1", name: "middle" });
  });

  it("suffixes a taken name with the lowest free number", () => {
    const result = mustApply(longChain(), { type: "node/rename", path: "/filter2", name: "filter" });
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/filter", "/filter1", "/source1"]);
    const again = mustApply(longChain(), { type: "node/rename", path: "/filter2", name: "source1" });
    expect(again.events).toEqual([{ type: "node:renamed", renames: [{ from: "/filter2", to: "/source2" }] }]);
  });

  it("replaces the trailing digits of a taken name with the lowest free number", () => {
    const graph = applyAll(longChain(), [{ type: "node/create", nodeType: "test::source::v1", parent: "/" }]);
    const result = mustApply(graph, { type: "node/rename", path: "/filter2", name: "source1" });
    expect(result.events).toEqual([{ type: "node:renamed", renames: [{ from: "/filter2", to: "/source3" }] }]);
    const kept = mustApply(graph, { type: "node/rename", path: "/filter2", name: "source7" });
    expect(kept.events).toEqual([{ type: "node:renamed", renames: [{ from: "/filter2", to: "/source7" }] }]);
  });

  it("is undone by its inverse when the name was suffixed", () => {
    expectInverseRestores(longChain(), { type: "node/rename", path: "/filter2", name: "source1" });
  });

  it("changes nothing when the node already has the name", () => {
    const graph = longChain();
    const result = mustApply(graph, { type: "node/rename", path: "/filter1", name: "filter1" });
    expect(result.graph).toBe(graph);
    expect(result.events).toEqual([]);
    expectInverseRestores(graph, { type: "node/rename", path: "/filter1", name: "filter1" });
  });

  it("re-keys descendants and the wires between them", () => {
    const filter = { type: "test::filter::v1", parms: {}, flags: {} };
    const base = longChain();
    const graph: Graph = {
      nodes: { ...base.nodes, "/filter1/a1": filter, "/filter1/b1": filter, "/filter10": filter },
      wires: [
        ...base.wires,
        { from: { node: "/filter1/a1", output: 0 }, to: { node: "/filter1/b1", input: 0 } },
      ].sort(compareWires),
    };
    const result = mustApply(graph, { type: "node/rename", path: "/filter1", name: "sub" });
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/filter10", "/filter2", "/source1", "/sub", "/sub/a1", "/sub/b1"]);
    expect(result.graph.wires).toContainEqual({ from: { node: "/sub/a1", output: 0 }, to: { node: "/sub/b1", input: 0 } });
    expect(result.events).toEqual([
      {
        type: "node:renamed",
        renames: [
          { from: "/filter1", to: "/sub" },
          { from: "/filter1/a1", to: "/sub/a1" },
          { from: "/filter1/b1", to: "/sub/b1" },
        ],
      },
    ]);
    expectInverseRestores(graph, { type: "node/rename", path: "/filter1", name: "sub" });
  });

  it("does not mutate the input graph", () => {
    const graph = longChain();
    const before = structuredClone(graph);
    mustApply(graph, { type: "node/rename", path: "/filter1", name: "middle" });
    expect(graph).toEqual(before);
  });

  it("rejects a missing path and a malformed name", () => {
    expect(errorOf(longChain(), { type: "node/rename", path: "/nope", name: "x" })).toEqual({ type: "path-not-found", path: "/nope" });
    expect(errorOf(longChain(), { type: "node/rename", path: "/", name: "x" })).toEqual({ type: "path-not-found", path: "/" });
    expect(errorOf(longChain(), { type: "node/rename", path: "/filter1", name: "1bad" })).toEqual({ type: "malformed-name", name: "1bad" });
  });
});
