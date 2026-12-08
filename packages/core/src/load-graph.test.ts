import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
import { emptyGraph, type Graph } from "./graph.js";
import { FORMAT_VERSION } from "./json-format.js";
import { loadGraph } from "./load-graph.js";
import type { LoadError } from "./load-error.js";
import { migrateToLatest } from "./migrations.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { saveGraph } from "./save-graph.js";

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

const fixtureV1 = readFileSync(new URL("./test/fixtures/graph-v1.json", import.meta.url), "utf8");

function stringify(document: unknown): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

function mustLoad(json: unknown): Graph {
  const result = loadGraph(json, types);
  if (!result.ok) throw new Error(`unexpected load errors: ${JSON.stringify(result.errors)}`);
  return result.graph;
}

function errorsOf(json: unknown): readonly LoadError[] {
  const result = loadGraph(json, types);
  if (result.ok) throw new Error("expected load to fail");
  return result.errors;
}

function applyAll(graph: Graph, commands: readonly Command[]): Graph {
  let current = graph;
  for (const command of commands) {
    const result = applyCommand(current, command, types);
    if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
    current = result.graph;
  }
  return current;
}

/** A minimal valid document with the given nodes and wires. */
function doc(nodes: unknown, wires: unknown = []): Record<string, unknown> {
  return { format: "lovely-nodes", version: 1, nodes, wires };
}

describe("saveGraph", () => {
  it("writes an empty graph as the format marker, the latest version and empty tables", () => {
    expect(saveGraph(emptyGraph())).toEqual({ format: "lovely-nodes", version: FORMAT_VERSION, nodes: {}, wires: [] });
  });

  it("sorts nodes by path, parms by name and keys in a fixed order, regardless of insertion order", () => {
    const graph: Graph = {
      nodes: {
        "/b": { flags: { display: true }, parms: { z: 1, a: "x" }, type: "test::filter::v1" },
        "/a": { type: "test::filter::v1", parms: {}, flags: {} },
      },
      wires: [],
    };
    const text = stringify(saveGraph(graph));
    expect(text).toBe(
      stringify({
        format: "lovely-nodes",
        version: 1,
        nodes: {
          "/a": { type: "test::filter::v1", parms: {} },
          "/b": { type: "test::filter::v1", parms: { a: "x", z: 1 }, flags: { display: true } },
        },
        wires: [],
      }),
    );
  });

  it("sorts wires by their to end and writes from before to", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", parent: "/", nodeType: "test::source::v1", name: "src" },
      { type: "node/create", parent: "/", nodeType: "test::filter::v1", name: "f" },
      { type: "wire/connect", from: { node: "/src", output: 0 }, to: { node: "/f", input: 1 } },
      { type: "wire/connect", from: { node: "/src", output: 0 }, to: { node: "/f", input: 0 } },
    ]);
    const shuffled: Graph = { ...graph, wires: [...graph.wires].reverse() };
    expect(saveGraph(shuffled).wires).toEqual([
      { from: { node: "/src", output: 0 }, to: { node: "/f", input: 0 } },
      { from: { node: "/src", output: 0 }, to: { node: "/f", input: 1 } },
    ]);
    expect(Object.keys(saveGraph(graph).wires[0] ?? {})).toEqual(["from", "to"]);
  });

  it("leaves flags out when none is on", () => {
    const graph: Graph = { nodes: { "/a": { type: "test::filter::v1", parms: {}, flags: {} } }, wires: [] };
    expect(saveGraph(graph).nodes["/a"]).toEqual({ type: "test::filter::v1", parms: {} });
  });
});

describe("loadGraph round trip", () => {
  it("save → load → save is byte-identical for a graph built by commands", () => {
    const built = applyAll(emptyGraph(), [
      { type: "node/create", parent: "/", nodeType: "test::source::v1", name: "src", parms: { size: "640x480" } },
      { type: "node/create", parent: "/", nodeType: "test::filter::v1", name: "net" },
      { type: "node/create", parent: "/", nodeType: "test::filter::v1", name: "f" },
      { type: "wire/connect", from: { node: "/src", output: 0 }, to: { node: "/f", input: 0 } },
      { type: "flag/set", path: "/f", flag: "display", value: true },
      { type: "flag/set", path: "/src", flag: "bypass", value: true },
    ]);
    // A node nested under a non-subnet is added by hand: it loads, and validate reports it.
    const graph: Graph = {
      ...built,
      nodes: { ...built.nodes, "/net/inner": { type: "test::filter::v1", parms: {}, flags: {} } },
    };
    const first = stringify(saveGraph(graph));
    const loaded = mustLoad(JSON.parse(first));
    expect(loaded).toEqual(graph);
    expect(stringify(saveGraph(loaded))).toBe(first);
  });

  it("round-trips expressions on int, float, string, toggle and menu parms", () => {
    const parms = {
      count: { expr: "(+ 1 (ch ../other/count))" },
      loop: { expr: "" },
      mode: { expr: "(ch mode2)" },
      rate: { expr: "\\(ch not/a/reference)" },
      size: { expr: "640x480" },
    };
    const text = stringify(doc({ "/src": { type: "test::source::v1", parms } }));
    const graph = mustLoad(JSON.parse(text));
    expect(graph.nodes["/src"]?.parms).toEqual(parms);
    expect(stringify(saveGraph(graph))).toBe(text);
  });

  it("the checked-in v1 fixture loads and saves back byte-identical", () => {
    const graph = mustLoad(JSON.parse(fixtureV1));
    expect(Object.keys(graph.nodes)).toHaveLength(5);
    expect(stringify(saveGraph(graph))).toBe(fixtureV1);
  });

  it("accepts the document as a JSON string", () => {
    expect(mustLoad(fixtureV1)).toEqual(mustLoad(JSON.parse(fixtureV1)));
  });

  it("keeps a node of unknown type verbatim through load → save", () => {
    const node = { type: "other::mystery::v7", parms: { level: 0.5, anything: "kept" }, flags: { bypass: true } };
    const graph = mustLoad(doc({ "/legacy1": node }));
    expect(graph.nodes["/legacy1"]).toEqual(node);
    expect(saveGraph(graph).nodes["/legacy1"]).toEqual({
      type: "other::mystery::v7",
      parms: { anything: "kept", level: 0.5 },
      flags: { bypass: true },
    });
  });
});

describe("loadGraph fills and tolerates", () => {
  it("fills parms missing from the file with the type's defaults", () => {
    const graph = mustLoad(doc({ "/src": { type: "test::source::v1", parms: { size: "640x480" } } }));
    expect(graph.nodes["/src"]?.parms).toEqual({ size: "640x480", rate: 25, count: 3, loop: false, mode: "a" });
  });

  it("fills all parms when the node has no parms field", () => {
    const graph = mustLoad(doc({ "/src": { type: "test::source::v1" } }));
    expect(graph.nodes["/src"]?.parms).toEqual({ size: "320x240", rate: 25, count: 3, loop: false, mode: "a" });
  });

  it("keeps parms the type does not declare and values of the wrong kind", () => {
    const graph = mustLoad(doc({ "/src": { type: "test::source::v1", parms: { extra: true, count: "many" } } }));
    expect(graph.nodes["/src"]?.parms["extra"]).toBe(true);
    expect(graph.nodes["/src"]?.parms["count"]).toBe("many");
  });

  it("drops a value the file has for a button, which holds nothing", () => {
    const withButton = createRegistry([
      { type: "test::cache::v1", inputs: [], outputs: [], parms: [{ name: "save", type: "button" }, { name: "file", type: "string", default: "" }] },
    ]);
    const result = loadGraph(doc({ "/cache1": { type: "test::cache::v1", parms: { save: true } } }), withButton);
    expect(result.ok && result.graph.nodes["/cache1"]?.parms).toEqual({ file: "" });
  });

  it("treats missing flags as off and drops flags set to false", () => {
    const graph = mustLoad(
      doc({
        "/a": { type: "test::filter::v1", parms: {} },
        "/b": { type: "test::filter::v1", parms: {}, flags: { display: false, bypass: true } },
      }),
    );
    expect(graph.nodes["/a"]?.flags).toEqual({});
    expect(graph.nodes["/b"]?.flags).toEqual({ bypass: true });
  });

  it("loads and saves template and lock", () => {
    const graph = mustLoad(
      doc({ "/a": { type: "test::filter::v1", parms: {}, flags: { lock: true, template: true, bypass: false } } }),
    );
    expect(graph.nodes["/a"]?.flags).toEqual({ template: true, lock: true });
    expect(saveGraph(graph).nodes["/a"]?.flags).toEqual({ template: true, lock: true });
  });

  it("treats a missing wires field as no wires", () => {
    const graph = mustLoad({ format: "lovely-nodes", version: 1, nodes: {} });
    expect(graph).toEqual(emptyGraph());
  });

  it("accepts out-of-range ports, which validate reports", () => {
    const graph = mustLoad(
      doc(
        { "/a": { type: "test::filter::v1" }, "/b": { type: "test::filter::v1" } },
        [{ from: { node: "/a", output: 5 }, to: { node: "/b", input: 9 } }],
      ),
    );
    expect(graph.wires).toHaveLength(1);
  });

  it("stores wires sorted by their to end", () => {
    const graph = mustLoad(
      doc({ "/a": { type: "test::filter::v1" }, "/b": { type: "test::filter::v1" } }, [
        { from: { node: "/a", output: 0 }, to: { node: "/b", input: 1 } },
        { from: { node: "/b", output: 0 }, to: { node: "/a", input: 0 } },
      ]),
    );
    expect(graph.wires.map((wire) => wire.to.node)).toEqual(["/a", "/b"]);
  });
});

describe("loadGraph rejects", () => {
  it("text that is not JSON", () => {
    expect(errorsOf("{ not json")).toEqual([{ type: "not-json" }]);
  });

  it("a value that is not a JSON object", () => {
    expect(errorsOf(undefined)).toEqual([{ type: "not-json" }]);
    expect(errorsOf([])).toEqual([{ type: "not-json" }]);
  });

  it("a wrong format marker", () => {
    expect(errorsOf({ ...doc({}), format: "other-tool" })).toEqual([{ type: "wrong-format" }]);
  });

  it("a version that is not a positive integer", () => {
    expect(errorsOf({ ...doc({}), version: "1" })).toEqual([{ type: "unknown-version" }]);
    expect(errorsOf({ ...doc({}), version: 0 })).toEqual([{ type: "unknown-version" }]);
  });

  it("a version newer than the library", () => {
    expect(errorsOf({ ...doc({}), version: FORMAT_VERSION + 1 })).toEqual([
      { type: "newer-version", version: FORMAT_VERSION + 1 },
    ]);
  });

  it("missing fields", () => {
    expect(errorsOf({ format: "lovely-nodes", version: 1 })).toEqual([
      { type: "malformed", at: "/nodes", expected: "object" },
    ]);
    expect(errorsOf(doc({ "/a": { parms: {} } }))).toEqual([
      { type: "malformed", at: "/nodes/~1a/type", expected: "string" },
    ]);
    expect(errorsOf(doc({ "/a": { type: "test::filter::v1" } }, [{ to: { node: "/a", input: 0 } }]))).toEqual([
      { type: "malformed", at: "/wires/0/from", expected: "object" },
    ]);
  });

  it("a parm object that is not exactly { expr: string }, at that parm", () => {
    const shapes: unknown[] = [{}, { expr: 1 }, { expr: null }, { expr: "x", extra: true }, { value: "x" }, []];
    for (const shape of shapes) {
      expect(errorsOf(doc({ "/a": { type: "test::source::v1", parms: { count: shape } } }))).toEqual([
        { type: "malformed", at: "/nodes/~1a/parms/count", expected: "number, string, boolean or { expr: string }" },
      ]);
    }
  });

  it("wrong primitive kinds", () => {
    expect(errorsOf(doc({ "/a": { type: "test::filter::v1", parms: { x: null } } }))).toEqual([
      { type: "malformed", at: "/nodes/~1a/parms/x", expected: "number, string, boolean or { expr: string }" },
    ]);
    expect(errorsOf(doc({ "/a": { type: "test::filter::v1", flags: { display: "yes" } } }))).toEqual([
      { type: "malformed", at: "/nodes/~1a/flags/display", expected: "boolean" },
    ]);
    expect(errorsOf(doc({ "/a": { type: "test::filter::v1", flags: { hidden: true } } }))).toEqual([
      { type: "malformed", at: "/nodes/~1a/flags/hidden", expected: "a known flag" },
    ]);
    expect(
      errorsOf(doc({ "/a": { type: "test::filter::v1" } }, [{ from: { node: "/a", output: 0.5 }, to: { node: "/a", input: 0 } }])),
    ).toEqual([{ type: "malformed", at: "/wires/0/from/output", expected: "non-negative integer" }]);
    expect(errorsOf({ ...doc({}), wires: {} })).toEqual([{ type: "malformed", at: "/wires", expected: "array" }]);
  });

  it("bad path syntax", () => {
    for (const path of ["a", "/", "/a/", "/1a", "/a//b", "/a-b"]) {
      expect(errorsOf(doc({ [path]: { type: "test::filter::v1" } }))).toEqual([{ type: "bad-path", path }]);
    }
  });

  it("a node whose parent path does not exist", () => {
    expect(errorsOf(doc({ "/net/inner": { type: "test::filter::v1" } }))).toEqual([
      { type: "missing-parent", path: "/net/inner", parent: "/net" },
    ]);
  });

  it("two wires into one input", () => {
    const to = { node: "/b", input: 0 };
    const nodes = { "/a": { type: "test::filter::v1" }, "/b": { type: "test::filter::v1" } };
    expect(
      errorsOf(
        doc(nodes, [
          { from: { node: "/a", output: 0 }, to },
          { from: { node: "/a", output: 0 }, to },
        ]),
      ),
    ).toEqual([{ type: "duplicate-input-wire", to }]);
  });

  it("a wire to a missing node", () => {
    const nodes = { "/a": { type: "test::filter::v1" } };
    expect(errorsOf(doc(nodes, [{ from: { node: "/a", output: 0 }, to: { node: "/gone", input: 0 } }]))).toEqual([
      { type: "missing-wire-node", end: "to", node: "/gone" },
    ]);
    expect(errorsOf(doc(nodes, [{ from: { node: "/gone", output: 0 }, to: { node: "/a", input: 0 } }]))).toEqual([
      { type: "missing-wire-node", end: "from", node: "/gone" },
    ]);
  });

  it("reports every structural problem it finds, not only the first", () => {
    const errors = errorsOf(doc({ bad: { type: "test::filter::v1" }, "/c": { type: 3 } }));
    expect(errors).toHaveLength(2);
  });
});

describe("migrateToLatest", () => {
  it("passes a latest-version document through unchanged", () => {
    const document = doc({});
    expect(migrateToLatest(document, FORMAT_VERSION)).toBe(document);
  });

  it("runs each migration from the saved version up to the latest", () => {
    const steps = [
      (old: unknown) => ({ step: 1, old }),
      (old: unknown) => ({ step: 2, old }),
    ];
    expect(migrateToLatest("v1", 1, steps)).toEqual({ step: 2, old: { step: 1, old: "v1" } });
    expect(migrateToLatest("v2", 2, steps)).toEqual({ step: 2, old: "v2" });
  });
});
