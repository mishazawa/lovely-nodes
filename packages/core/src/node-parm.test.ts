import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import { applyTransaction } from "./apply-transaction.js";
import type { Command } from "./command.js";
import { emptyGraph, type Graph, type ParmValue } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { saveGraph } from "./save-graph.js";
import { SUBNET_TYPE, coreNodeTypes } from "./subnet.js";

// `node` parms (ADR 0030): created, set, loaded and rewritten on rename and reparent.

const LINKER = "test::linker::v1";

const types: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  {
    type: LINKER,
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [
      { name: "target", type: "node", default: "" },
      { name: "label", type: "string", default: "" },
      { name: "n", type: "float", default: 0 },
    ],
  },
]);

function mustApply(graph: Graph, command: Command) {
  const result = applyCommand(graph, command, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result;
}

function mustTransact(graph: Graph, commands: readonly Command[]): Graph {
  const result = applyTransaction(graph, commands, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result.graph;
}

function linker(parent: string, name: string, parms: Record<string, ParmValue> = {}): Command {
  return { type: "node/create", nodeType: LINKER, parent, name, parms };
}

function subnet(parent: string, name: string): Command {
  return { type: "node/create", nodeType: SUBNET_TYPE, parent, name };
}

/** Applies `command`, checks its inverse restores `graph` exactly, and returns the result. */
function applyAndCheckInverse(graph: Graph, command: Command) {
  const result = mustApply(graph, command);
  const back = applyTransaction(result.graph, result.inverse, types);
  if (!back.ok) throw new Error(`inverse refused: ${back.error.type}`);
  expect(saveGraph(back.graph)).toEqual(saveGraph(graph));
  expect(back.graph).toEqual(graph);
  return result;
}

function parmOf(graph: Graph, path: string, parm: string): ParmValue | undefined {
  return graph.nodes[path]?.parms[parm];
}

describe("node parms in commands", () => {
  it("node/create fills the default and accepts a path or an expression", () => {
    const graph = mustTransact(emptyGraph(), [
      linker("/", "a"),
      linker("/", "b", { target: "../a" }),
      linker("/", "c", { target: { expr: "(ch ../a/label)" } }),
    ]);
    expect(parmOf(graph, "/a", "target")).toBe("");
    expect(parmOf(graph, "/b", "target")).toBe("../a");
    expect(parmOf(graph, "/c", "target")).toEqual({ expr: "(ch ../a/label)" });
  });

  it("node/create and parm/set refuse a value that is not a string", () => {
    expect(applyCommand(emptyGraph(), linker("/", "a", { target: 3 }), types)).toEqual({
      ok: false,
      error: { type: "wrong-parm-kind", parm: "target", expected: "node" },
    });
    const graph = mustTransact(emptyGraph(), [linker("/", "a")]);
    expect(applyCommand(graph, { type: "parm/set", path: "/a", parm: "target", value: true }, types)).toEqual({
      ok: false,
      error: { type: "wrong-parm-kind", parm: "target", expected: "node" },
    });
  });

  it("parm/set takes a path and its inverse sets the old one back", () => {
    const graph = mustTransact(emptyGraph(), [linker("/", "a"), linker("/", "b")]);
    const result = applyAndCheckInverse(graph, { type: "parm/set", path: "/b", parm: "target", value: "/a" });
    expect(parmOf(result.graph, "/b", "target")).toBe("/a");
  });

  it("save → load round-trips node parms as plain strings", () => {
    const graph = mustTransact(emptyGraph(), [
      subnet("/", "net"),
      linker("/net", "end1"),
      linker("/net", "begin1", { target: "../end1" }),
      linker("/", "abs", { target: "/net/end1" }),
    ]);
    const saved = saveGraph(graph);
    expect(saved.nodes["/net/begin1"]?.parms?.["target"]).toBe("../end1");
    const loaded = loadGraph(JSON.parse(JSON.stringify(saved)), types);
    if (!loaded.ok) throw new Error("load failed");
    expect(loaded.graph).toEqual(graph);
    expect(saveGraph(loaded.graph)).toEqual(saved);
  });
});

/**
 * Root: net (subnet), dest (subnet), out.
 * /net: end1, begin1 (`../end1`), abs (`/net/end1`), self (`.`), weird (`.././end1`),
 * expr (an expression in its node parm), label (a string parm that looks like a path).
 * /out names /net/end1 relatively, /net absolutely.
 */
function fixture(): Graph {
  return mustTransact(emptyGraph(), [
    subnet("/", "net"),
    subnet("/", "dest"),
    linker("/net", "end1"),
    linker("/net", "begin1", { target: "../end1" }),
    linker("/net", "abs", { target: "/net/end1" }),
    linker("/net", "self", { target: "." }),
    linker("/net", "weird", { target: ".././end1" }),
    linker("/net", "expr", { target: { expr: "(ch ../end1/label)" } }),
    linker("/net", "look", { label: "../end1" }),
    linker("/", "out", { target: "../net/end1" }),
    linker("/", "outer", { target: "/net" }),
  ]);
}

describe("node/rename rewrites node parms", () => {
  it("rewrites every path naming the renamed node in its own style", () => {
    const graph = fixture();
    const result = applyAndCheckInverse(graph, { type: "node/rename", path: "/net/end1", name: "loop_end" });
    expect(parmOf(result.graph, "/net/begin1", "target")).toBe("../loop_end");
    expect(parmOf(result.graph, "/net/abs", "target")).toBe("/net/loop_end");
    expect(parmOf(result.graph, "/net/weird", "target")).toBe("../loop_end");
    expect(parmOf(result.graph, "/out", "target")).toBe("../net/loop_end");
    // A string parm is not a path, and the expression's reference is rewritten as ever.
    expect(parmOf(result.graph, "/net/look", "label")).toBe("../end1");
    expect(parmOf(result.graph, "/net/expr", "target")).toEqual({ expr: "(ch ../loop_end/label)" });
  });

  it("reports each rewritten node parm with a parm:changed event, sorted by path then parm", () => {
    const result = mustApply(fixture(), { type: "node/rename", path: "/net/end1", name: "loop_end" });
    const changed = result.events.filter((event) => event.type === "parm:changed");
    expect(changed).toEqual([
      { type: "parm:changed", path: "/net/abs", parm: "target", value: "/net/loop_end", previous: "/net/end1" },
      { type: "parm:changed", path: "/net/begin1", parm: "target", value: "../loop_end", previous: "../end1" },
      { type: "parm:changed", path: "/net/expr", parm: "target", value: { expr: "(ch ../loop_end/label)" }, previous: { expr: "(ch ../end1/label)" } },
      { type: "parm:changed", path: "/net/weird", parm: "target", value: "../loop_end", previous: ".././end1" },
      { type: "parm:changed", path: "/out", parm: "target", value: "../net/loop_end", previous: "../net/end1" },
    ]);
  });

  it("rewrites the paths into a renamed subnet's subtree, and keeps those held inside that still reach", () => {
    const graph = fixture();
    const result = applyAndCheckInverse(graph, { type: "node/rename", path: "/net", name: "loop" });
    expect(parmOf(result.graph, "/loop/begin1", "target")).toBe("../end1");
    expect(parmOf(result.graph, "/loop/self", "target")).toBe(".");
    expect(parmOf(result.graph, "/loop/abs", "target")).toBe("/loop/end1");
    expect(parmOf(result.graph, "/out", "target")).toBe("../loop/end1");
    expect(parmOf(result.graph, "/outer", "target")).toBe("/loop");
  });

  it("leaves a node of unknown type alone", () => {
    const graph: Graph = {
      nodes: {
        "/end1": { type: LINKER, parms: { target: "", label: "", n: 0 }, flags: {} },
        "/ghost": { type: "test::gone::v1", parms: { target: "../end1" }, flags: {} },
      },
      wires: [],
    };
    const result = applyAndCheckInverse(graph, { type: "node/rename", path: "/end1", name: "e" });
    expect(parmOf(result.graph, "/ghost", "target")).toBe("../end1");
  });
});

describe("node/reparent rewrites node parms", () => {
  it("rewrites relative paths held by a holder that moves to another level", () => {
    const graph = mustTransact(emptyGraph(), [
      subnet("/", "sub"),
      linker("/", "end1"),
      linker("/", "begin1", { target: "../end1" }),
      linker("/", "abs", { target: "/end1" }),
    ]);
    const result = applyAndCheckInverse(graph, { type: "node/reparent", path: "/begin1", parent: "/sub" });
    expect(parmOf(result.graph, "/sub/begin1", "target")).toBe("../../end1");
    const moved = applyAndCheckInverse(graph, { type: "node/reparent", path: "/abs", parent: "/sub" });
    expect(parmOf(moved.graph, "/sub/abs", "target")).toBe("/end1");
  });

  it("rewrites paths naming the moved node and keeps paths between nodes that move together", () => {
    const graph = fixture();
    const result = applyAndCheckInverse(graph, { type: "node/reparent", path: "/net", parent: "/dest" });
    expect(parmOf(result.graph, "/dest/net/begin1", "target")).toBe("../end1");
    expect(parmOf(result.graph, "/dest/net/abs", "target")).toBe("/dest/net/end1");
    expect(parmOf(result.graph, "/out", "target")).toBe("../dest/net/end1");
    expect(parmOf(result.graph, "/outer", "target")).toBe("/dest/net");
  });

  it("puts the parm/set inverses after the move back, at the old paths", () => {
    const graph = mustTransact(emptyGraph(), [subnet("/", "sub"), linker("/", "end1"), linker("/", "begin1", { target: "../end1" })]);
    const result = mustApply(graph, { type: "node/reparent", path: "/begin1", parent: "/sub" });
    expect(result.inverse).toEqual([
      { type: "node/reparent", path: "/sub/begin1", parent: "/", name: "begin1" },
      { type: "parm/set", path: "/begin1", parm: "target", value: "../end1" },
    ]);
  });
});

describe("node parms inside a multiparm instance (ADR 0029, ADR 0030)", () => {
  const MULTI = "test::multilinker::v1";
  const multiTypes: NodeTypeRegistry = createRegistry([
    ...coreNodeTypes,
    { type: LINKER, inputs: [], outputs: [{ type: "video" }], parms: [{ name: "target", type: "node", default: "" }] },
    {
      type: MULTI,
      inputs: [],
      outputs: [{ type: "video" }],
      parms: [{ name: "objects", type: "multi", default: 2, parms: [{ name: "obj#", type: "node", default: "" }] }],
    },
  ]);

  it("rewrites an instance's path on rename of its target, and the inverse restores it", () => {
    let graph = emptyGraph();
    for (const command of [
      { type: "node/create", nodeType: LINKER, parent: "/", name: "a" },
      { type: "node/create", nodeType: MULTI, parent: "/", name: "m", parms: { obj2: "../a" } },
    ] as const satisfies readonly Command[]) {
      const created = applyCommand(graph, command, multiTypes);
      if (!created.ok) throw new Error(created.error.type);
      graph = created.graph;
    }
    const renamed = applyCommand(graph, { type: "node/rename", path: "/a", name: "b" }, multiTypes);
    if (!renamed.ok) throw new Error(renamed.error.type);
    expect(renamed.graph.nodes["/m"]?.parms["obj2"]).toBe("../b");
    const back = applyTransaction(renamed.graph, renamed.inverse, multiTypes);
    if (!back.ok) throw new Error(back.error.type);
    expect(back.graph).toEqual(graph);
  });
});
