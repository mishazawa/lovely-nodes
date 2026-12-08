import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command, NodeCreate } from "./command.js";
import { effectiveSource } from "./effective-source.js";
import { emptyGraph, type Graph, type ParmValue } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { portsOf } from "./ports.js";
import { saveGraph } from "./save-graph.js";
import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, SUBNET_TYPE, coreNodeTypes } from "./subnet.js";
import { validate } from "./validate.js";

const types: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  { type: "test::video::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: "test::audio::v1", inputs: [], outputs: [{ type: "audio" }], parms: [] },
  { type: "test::vfilter::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
  {
    type: "test::merge::v1",
    inputs: [],
    multiInput: { accepts: ["video"] },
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

function create(nodeType: string, parent: string, name?: string, parms?: Record<string, ParmValue>): NodeCreate {
  return {
    type: "node/create",
    nodeType,
    parent,
    ...(name === undefined ? {} : { name }),
    ...(parms === undefined ? {} : { parms }),
  };
}

function connect(from: string, to: string, input = 0, output = 0): Command {
  return { type: "wire/connect", from: { node: from, output }, to: { node: to, input } };
}

/**
 * /src → /net (subnet) → /after, merge1 consuming the subnet too.
 * Inside: in1 (input 1) → blur1 → out1 (output 1); a nested subnet /net/deep holding
 * a lone source; blur1 holds display.
 */
function nested(): Graph {
  return applyAll(emptyGraph(), [
    create("test::video::v1", "/", "src"),
    create(SUBNET_TYPE, "/", "net"),
    create("test::vfilter::v1", "/", "after"),
    create("test::merge::v1", "/", "merge1"),
    connect("/src", "/net"),
    connect("/net", "/after"),
    connect("/src", "/merge1"),
    connect("/net", "/merge1", 1),
    create(SUBNET_INPUT_TYPE, "/net", "in1"),
    create("test::vfilter::v1", "/net", "blur1"),
    create(SUBNET_OUTPUT_TYPE, "/net", "out1"),
    create(SUBNET_TYPE, "/net", "deep"),
    create("test::video::v1", "/net/deep", "inner"),
    connect("/net/in1", "/net/blur1"),
    connect("/net/blur1", "/net/out1"),
    { type: "flag/set", path: "/net/blur1", flag: "display", value: true },
  ]);
}

describe("subnet ports", () => {
  it("come from the inputs and outputs parms, all typed *", () => {
    const ports = portsOf({ type: SUBNET_TYPE, parms: { inputs: 6, outputs: 2 } }, types);
    expect(ports?.inputs).toHaveLength(6);
    expect(ports?.inputs.every((input) => input.accepts.includes("*"))).toBe(true);
    expect(ports?.outputs).toEqual([{ type: "*" }, { type: "*" }]);
    expect(ports?.minInputs).toBe(0);
  });

  it("fall back to the defaults when the parms are missing, as for a node not created yet", () => {
    const ports = portsOf({ type: SUBNET_TYPE, parms: {} }, types);
    expect(ports?.inputs).toHaveLength(4);
    expect(ports?.outputs).toHaveLength(1);
  });

  it("are fixed at creation: parm/set on inputs or outputs is refused", () => {
    const graph = applyAll(emptyGraph(), [create(SUBNET_TYPE, "/", "net", { inputs: 5 })]);
    expect(graph.nodes["/net"]?.parms).toEqual({ inputs: 5, outputs: 1 });
    expect(errorOf(graph, { type: "parm/set", path: "/net", parm: "inputs", value: 6 })).toEqual({
      type: "parm-fixed",
      path: "/net",
      parm: "inputs",
    });
    expect(errorOf(graph, { type: "parm/set", path: "/net", parm: "outputs", value: 2 })).toEqual({
      type: "parm-fixed",
      path: "/net",
      parm: "outputs",
    });
  });

  it("refuse an expression on inputs or outputs, at creation and through parm/set", () => {
    const graph = applyAll(emptyGraph(), [create(SUBNET_TYPE, "/", "net")]);
    expect(errorOf(graph, { type: "parm/set", path: "/net", parm: "inputs", value: { expr: "5" } })).toEqual({
      type: "parm-fixed",
      path: "/net",
      parm: "inputs",
    });
    expect(errorOf(emptyGraph(), create(SUBNET_TYPE, "/", "net", { outputs: { expr: "2" } }))).toEqual({
      type: "wrong-parm-kind",
      parm: "outputs",
      expected: "int",
    });
  });

  it("refuses counts below the minimum at creation", () => {
    expect(errorOf(emptyGraph(), create(SUBNET_TYPE, "/", "net", { inputs: 3 }))).toEqual({
      type: "parm-out-of-range",
      parm: "inputs",
      value: 3,
      min: 4,
    });
    expect(errorOf(emptyGraph(), create(SUBNET_TYPE, "/", "net", { outputs: 0 }))).toEqual({
      type: "parm-out-of-range",
      parm: "outputs",
      value: 0,
      min: 1,
    });
  });

  it("let wires use every port the parms give", () => {
    const graph = applyAll(emptyGraph(), [
      create("test::video::v1", "/", "src"),
      create(SUBNET_TYPE, "/", "net", { inputs: 5, outputs: 2 }),
      create("test::vfilter::v1", "/", "after"),
      connect("/src", "/net", 4),
      connect("/net", "/after", 0, 1),
    ]);
    expect(graph.wires).toHaveLength(2);
    expect(errorOf(graph, connect("/src", "/net", 5))).toEqual({
      type: "port-out-of-range",
      path: "/net",
      port: "input",
      index: 5,
    });
  });
});

describe("node/create in a subnet", () => {
  it("puts the node in the subnet's network, which has its own display node", () => {
    const graph = applyAll(emptyGraph(), [create("test::video::v1", "/", "src"), create(SUBNET_TYPE, "/", "net")]);
    const result = mustApply(graph, create("test::vfilter::v1", "/net"));
    expect(result.graph.nodes["/net/vfilter1"]?.flags).toEqual({ display: true });
    expect(result.graph.nodes["/src"]?.flags).toEqual({ display: true });
    expect(result.events).toEqual([
      { type: "node:created", path: "/net/vfilter1", nodeType: "test::vfilter::v1" },
      { type: "flag:changed", path: "/net/vfilter1", flag: "display", value: true },
    ]);
  });

  it("names nodes among the subnet's children only", () => {
    const graph = applyAll(emptyGraph(), [create("test::vfilter::v1", "/"), create(SUBNET_TYPE, "/", "net")]);
    const result = mustApply(graph, create("test::vfilter::v1", "/net"));
    expect(Object.hasOwn(result.graph.nodes, "/net/vfilter1")).toBe(true);
  });

  it("is undone by its inverse, display included", () => {
    const graph = nested();
    expectInverseRestores(graph, create("test::vfilter::v1", "/net"));
    expectInverseRestores(graph, { ...create("test::vfilter::v1", "/net"), flags: { display: true } });
    expectInverseRestores(graph, create("test::vfilter::v1", "/net/deep"));
  });

  it("refuses a parent that is not a subnet, and a missing one", () => {
    const graph = nested();
    expect(errorOf(graph, create("test::vfilter::v1", "/src"))).toEqual({ type: "parent-not-network", path: "/src" });
    expect(errorOf(graph, create("test::vfilter::v1", "/nope"))).toEqual({ type: "path-not-found", path: "/nope" });
  });

  it("keeps wires inside one network", () => {
    expect(errorOf(nested(), connect("/src", "/net/blur1"))).toEqual({
      type: "wire-across-networks",
      from: { node: "/src", output: 0 },
      to: { node: "/net/blur1", input: 0 },
    });
  });
});

describe("node/delete of a subnet", () => {
  it("deletes the subtree and every wire inside and outside", () => {
    const result = mustApply(nested(), { type: "node/delete", path: "/net" });
    expect(Object.keys(result.graph.nodes).sort()).toEqual(["/after", "/merge1", "/src"]);
    expect(result.graph.wires).toEqual([{ from: { node: "/src", output: 0 }, to: { node: "/merge1", input: 0 } }]);
    const deleted = result.events.filter((event) => event.type === "node:deleted").map((event) => event.path);
    expect(deleted).toEqual(["/net/out1", "/net/in1", "/net/deep/inner", "/net/deep", "/net/blur1", "/net"]);
    expect(result.events.filter((event) => event.type === "wire:disconnected")).toHaveLength(5);
  });

  it("is undone by its inverse: children parents first, inner wires, outer wires, display", () => {
    const graph = nested();
    const result = mustApply(graph, { type: "node/delete", path: "/net" });
    const creates = result.inverse.filter((command) => command.type === "node/create");
    expect(creates.map((command) => (command.type === "node/create" ? command.name : ""))).toEqual([
      "net",
      "blur1",
      "deep",
      "inner",
      "in1",
      "out1",
    ]);
    expectInverseRestores(graph, { type: "node/delete", path: "/net" });
  });

  it("restores a multi-input position it fed", () => {
    const graph = applyAll(nested(), [connect("/src", "/merge1", 2)]);
    expectInverseRestores(graph, { type: "node/delete", path: "/net" });
  });

  it("deletes a nested subnet and only its subtree", () => {
    const graph = nested();
    const result = mustApply(graph, { type: "node/delete", path: "/net/deep" });
    expect(Object.hasOwn(result.graph.nodes, "/net/deep/inner")).toBe(false);
    expect(Object.hasOwn(result.graph.nodes, "/net/blur1")).toBe(true);
    expectInverseRestores(graph, { type: "node/delete", path: "/net/deep" });
  });

  it("moves display inside the subnet when its display node is deleted", () => {
    const result = mustApply(nested(), { type: "node/delete", path: "/net/blur1" });
    expect(result.graph.nodes["/net/in1"]?.flags).toEqual({ display: true });
    expect(result.graph.nodes["/src"]?.flags).toEqual({ display: true });
    expectInverseRestores(nested(), { type: "node/delete", path: "/net/blur1" });
  });
});

describe("node/rename of a subnet", () => {
  it("re-keys every descendant and the wires inside, and is undone by its inverse", () => {
    const graph = nested();
    const result = mustApply(graph, { type: "node/rename", path: "/net", name: "grade" });
    expect(Object.keys(result.graph.nodes).filter((path) => path.startsWith("/grade/")).sort()).toEqual([
      "/grade/blur1",
      "/grade/deep",
      "/grade/deep/inner",
      "/grade/in1",
      "/grade/out1",
    ]);
    expect(result.graph.wires).toContainEqual({
      from: { node: "/grade/in1", output: 0 },
      to: { node: "/grade/blur1", input: 0 },
    });
    expectInverseRestores(graph, { type: "node/rename", path: "/net", name: "grade" });
    expectInverseRestores(graph, { type: "node/rename", path: "/net/deep", name: "src" });
  });
});

describe("effectiveSource through subnets", () => {
  it("crosses a subnet_input to the outer source and a subnet output to what feeds its subnet_output", () => {
    const graph = nested();
    expect(effectiveSource(graph, { node: "/net/blur1", input: 0 })).toEqual({ node: "/src", output: 0 });
    expect(effectiveSource(graph, { node: "/after", input: 0 })).toEqual({ node: "/net/blur1", output: 0 });
  });

  it("falls back to the inner display node for output 0 without a subnet_output", () => {
    const graph = applyAll(nested(), [{ type: "node/delete", path: "/net/out1" }]);
    expect(effectiveSource(graph, { node: "/after", input: 0 })).toEqual({ node: "/net/blur1", output: 0 });
  });

  it("is undefined for an unwired subnet input", () => {
    const graph = applyAll(nested(), [{ type: "wire/disconnect", to: { node: "/net", input: 0 } }]);
    expect(effectiveSource(graph, { node: "/net/blur1", input: 0 })).toBeUndefined();
  });

  it("forwards input 0 of a bypassed subnet", () => {
    const graph = applyAll(nested(), [{ type: "flag/set", path: "/net", flag: "bypass", value: true }]);
    expect(effectiveSource(graph, { node: "/after", input: 0 })).toEqual({ node: "/src", output: 0 });
  });
});

describe("validate with subnets", () => {
  it("finds no problems in a well-formed nested graph", () => {
    expect(validate(nested(), types)).toEqual([]);
  });

  it("checks a subnet_input's consumer against the real outer source", () => {
    const graph = applyAll(nested(), [create("test::audio::v1", "/", "snd"), connect("/snd", "/net")]);
    expect(validate(graph, types)).toContainEqual({
      type: "port-type-mismatch",
      path: "/net/blur1",
      input: 0,
      from: { node: "/net/in1", output: 0 },
      portType: "audio",
      accepts: ["video"],
    });
  });

  it("checks an outer consumer against what feeds the subnet_output", () => {
    const graph = applyAll(nested(), [create("test::audio::v1", "/net", "snd"), connect("/net/snd", "/net/out1")]);
    expect(validate(graph, types)).toContainEqual({
      type: "port-type-mismatch",
      path: "/after",
      input: 0,
      from: { node: "/net", output: 0 },
      portType: "audio",
      accepts: ["video"],
    });
  });

  it("reports an unwired subnet input on the consumer inside, as a bypass with an empty input 0", () => {
    const graph = applyAll(nested(), [{ type: "wire/disconnect", to: { node: "/net", input: 0 } }]);
    const problems = validate(graph, types);
    expect(problems).toContainEqual({ type: "empty-input", path: "/net/blur1", input: 0 });
    expect(problems.some((problem) => problem.path === "/net" || problem.path === "/net/in1")).toBe(false);
  });

  it("reports a consumed output with no subnet_output, except output 1 that falls back to display", () => {
    const graph = applyAll(emptyGraph(), [
      create(SUBNET_TYPE, "/", "net", { outputs: 2 }),
      create("test::vfilter::v1", "/", "a"),
      create("test::vfilter::v1", "/", "b"),
      connect("/net", "/a", 0, 0),
      connect("/net", "/b", 0, 1),
      create("test::video::v1", "/net", "src"),
    ]);
    expect(validate(graph, types)).toEqual([
      { type: "empty-input", path: "/b", input: 0 },
      { type: "missing-subnet-output", path: "/net", output: 1 },
    ]);
  });

  it("reports output 1 of an empty subnet as missing", () => {
    const graph = applyAll(emptyGraph(), [
      create(SUBNET_TYPE, "/", "net"),
      create("test::vfilter::v1", "/", "a"),
      connect("/net", "/a"),
    ]);
    expect(validate(graph, types)).toEqual([
      { type: "empty-input", path: "/a", input: 0 },
      { type: "missing-subnet-output", path: "/net", output: 0 },
    ]);
  });

  it("reports subnet_input and subnet_output in the root network", () => {
    const graph = applyAll(emptyGraph(), [create(SUBNET_INPUT_TYPE, "/"), create(SUBNET_OUTPUT_TYPE, "/")]);
    expect(validate(graph, types)).toEqual([
      { type: "outside-subnet", path: "/subnet_input1" },
      { type: "outside-subnet", path: "/subnet_output1" },
    ]);
  });

  it("reports a subnet_input or subnet_output naming a port the subnet does not have", () => {
    const graph = applyAll(nested(), [
      { type: "parm/set", path: "/net/in1", parm: "input", value: 5 },
      { type: "parm/set", path: "/net/out1", parm: "output", value: 0 },
    ]);
    expect(validate(graph, types)).toEqual(
      expect.arrayContaining([
        { type: "subnet-port-out-of-range", path: "/net/in1", parm: "input", value: 5, count: 4 },
        { type: "subnet-port-out-of-range", path: "/net/out1", parm: "output", value: 0, count: 1 },
      ]),
    );
  });

  it("does not check the port number of a subnet_input or subnet_output holding an expression", () => {
    const graph = applyAll(nested(), [
      { type: "parm/set", path: "/net/in1", parm: "input", value: { expr: "(ch ../which)" } },
      { type: "parm/set", path: "/net/out1", parm: "output", value: { expr: "1" } },
    ]);
    expect(validate(graph, types).filter((problem) => problem.type === "subnet-port-out-of-range")).toEqual([]);
  });

  it("reports a node whose parent is not a subnet", () => {
    const graph: Graph = {
      nodes: {
        "/f": { type: "test::video::v1", parms: {}, flags: { display: true } },
        "/f/x": { type: "test::video::v1", parms: {}, flags: { display: true } },
      },
      wires: [],
    };
    expect(validate(graph, types)).toEqual([{ type: "parent-not-subnet", path: "/f/x", parent: "/f" }]);
  });

  it("does not report a bypassed subnet for forwarding a typed input through its * output", () => {
    const graph = applyAll(nested(), [{ type: "flag/set", path: "/net", flag: "bypass", value: true }]);
    expect(validate(graph, types)).toEqual([]);
  });
});

describe("JSON with subnets", () => {
  it("round-trips a nested graph: children are nodes at nested paths", () => {
    const graph = nested();
    const text = JSON.stringify(saveGraph(graph));
    const loaded = loadGraph(text, types);
    if (!loaded.ok) throw new Error("expected the nested graph to load");
    expect(loaded.graph).toEqual(graph);
    expect(JSON.stringify(saveGraph(loaded.graph))).toBe(text);
  });

  it("gives a loaded subnet without port-count parms the defaults", () => {
    const document = { format: "lovely-nodes", version: 1, nodes: { "/net": { type: SUBNET_TYPE } }, wires: [] };
    const loaded = loadGraph(document, types);
    if (!loaded.ok) throw new Error("expected load");
    expect(loaded.graph.nodes["/net"]?.parms).toEqual({ inputs: 4, outputs: 1 });
  });
});
