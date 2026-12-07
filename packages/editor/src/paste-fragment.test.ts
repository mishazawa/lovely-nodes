import {
  createRegistry,
  createStore,
  getNodeType,
  loadGraph,
  SUBNET_INPUT_TYPE,
  type Graph,
  type GraphNode,
  type NodeType,
  type NodeTypeRegistry,
} from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createEditorStore } from "./editor-store.js";
import { copyFragment, fragmentText, parseFragment, type Fragment } from "./fragment.js";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import type { Layout } from "./layout.js";
import { cornerUnderCursor, pasteFragment, type PasteResult } from "./paste-fragment.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { parmTypes } from "./test/parm-fixtures.js";
import { subnet, subnetTypes } from "./test/subnet-fixtures.js";

function knobsType(): NodeType {
  const found = getNodeType(parmTypes, "test::knobs::v1");
  if (found === undefined) throw new Error("no knobs type");
  return found;
}

/** The test types, core's subnet types and a node type with parms. */
const types: NodeTypeRegistry = createRegistry([...Object.values(subnetTypes), knobsType()]);

function knobs(parms: GraphNode["parms"], flags: GraphNode["flags"] = {}): GraphNode {
  return { type: "test::knobs::v1", parms: { count: 3, gain: 0.5, title: "hello", loop: false, dir: "clock", ...parms }, flags };
}

function subnetInput(input: number): GraphNode {
  return { type: SUBNET_INPUT_TYPE, parms: { input }, flags: {} };
}

/** Copy → clipboard text → parse, as Cmd+C then Cmd+V do. */
function throughClipboard(graph: Graph, layout: Layout, network: string, paths: readonly string[]): Fragment {
  const copied = copyFragment(graph, layout, network, paths);
  if (copied === null) throw new Error("nothing copied");
  const parsed = parseFragment(fragmentText(copied), types);
  if (parsed === null) throw new Error("clipboard text did not parse");
  return parsed;
}

function paste(graph: Graph, fragment: Fragment, network: string, layout: Layout = {}, corner = { x: 0, y: 0 }): PasteResult {
  const result = pasteFragment({ graph, types, fragment, network, layout, corner });
  if (result === null) throw new Error("nothing pasted");
  return result;
}

function applied(graph: Graph, result: PasteResult): Graph {
  const store = createStore({ graph, types });
  const outcome = store.dispatch(result.transaction);
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome.error)}`);
  return store.getGraph();
}

/*
 *   /src → /k1 → /k2 (display)
 */
const chain = graphOf(
  { "/src": node("source"), "/k1": knobs({ count: 7, dir: "cclock" }, { bypass: true }), "/k2": knobs({ title: "hi" }, { display: true }) },
  [wire("/src", "/k1"), wire("/k1", "/k2")],
);
const chainLayout: Layout = { "/src": { x: 0, y: 0 }, "/k1": { x: 0, y: 80 }, "/k2": { x: 40, y: 160 } };

describe("copyFragment and the clipboard text", () => {
  it("is a format v1 document with paths relative to the network, plus positions", () => {
    const graph = graphOf({ "/net": subnet(), "/net/a": node("source"), "/net/b": node("filter", { display: true }), "/c": node("filter") }, [
      wire("/net/a", "/net/b"),
    ]);
    const layout: Layout = { "/net/a": { x: 100, y: 50 }, "/net/b": { x: 120, y: 130 } };
    const fragment = copyFragment(graph, layout, "/net", ["/net/a", "/net/b", "/c"]);
    if (fragment === null) throw new Error("nothing copied");
    expect(JSON.parse(fragmentText(fragment))).toEqual({
      format: "lovely-nodes",
      version: 1,
      nodes: {
        "/a": { type: "test::source::v1", parms: {} },
        "/b": { type: "test::filter::v1", parms: {}, flags: { display: true } },
      },
      wires: [{ from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } }],
      positions: { "/a": { x: 0, y: 0 }, "/b": { x: 20, y: 80 } },
    });
    // Any format v1 loader reads it as a graph.
    expect(loadGraph(fragmentText(fragment), types).ok).toBe(true);
  });

  it("takes a subnet's whole subtree, but only wires between copied nodes", () => {
    const graph = graphOf(
      { "/src": node("source"), "/sub": subnet(), "/sub/in1": subnetInput(1), "/sub/f": node("filter", { display: true }) },
      [wire("/src", "/sub"), wire("/sub/in1", "/sub/f")],
    );
    const fragment = copyFragment(graph, {}, "/", ["/sub"]);
    expect(Object.keys(fragment?.graph.nodes ?? {}).sort()).toEqual(["/sub", "/sub/f", "/sub/in1"]);
    expect(fragment?.graph.wires).toEqual([wire("/sub/in1", "/sub/f")]);
  });

  it("is null when nothing selected is in the network", () => {
    expect(copyFragment(chain, chainLayout, "/", [])).toBeNull();
    expect(copyFragment(chain, chainLayout, "/", ["/missing"])).toBeNull();
  });
});

describe("parseFragment", () => {
  it("ignores text that is not a fragment", () => {
    expect(parseFragment("hello", types)).toBeNull();
    expect(parseFragment("", types)).toBeNull();
    expect(parseFragment("{}", types)).toBeNull();
    expect(parseFragment(JSON.stringify({ format: "other", version: 1, nodes: { "/a": { type: "test::source::v1" } } }), types)).toBeNull();
    expect(parseFragment(JSON.stringify({ format: "lovely-nodes", version: 1, nodes: {}, wires: [] }), types)).toBeNull();
    // A wire to a node that is not there: broken structure.
    const dangling = { format: "lovely-nodes", version: 1, nodes: { "/a": { type: "test::source::v1" } }, wires: [wire("/a", "/b")] };
    expect(parseFragment(JSON.stringify(dangling), types)).toBeNull();
  });

  it("reads a minimal fragment written by hand: no positions, parms filled from defaults", () => {
    const text = JSON.stringify({ format: "lovely-nodes", version: 1, nodes: { "/k": { type: "test::knobs::v1", parms: { count: 9 } } } });
    const fragment = parseFragment(text, types);
    expect(fragment?.graph.nodes["/k"]?.parms["count"]).toBe(9);
    expect(fragment?.graph.nodes["/k"]?.parms["title"]).toBe("hello");
    expect(fragment?.positions).toEqual({});
  });

  it("leaves malformed positions out", () => {
    const text = JSON.stringify({
      format: "lovely-nodes",
      version: 1,
      nodes: { "/a": { type: "test::source::v1" }, "/b": { type: "test::source::v1" } },
      positions: { "/a": { x: 1, y: 2 }, "/b": { x: "1" }, "/ghost": { x: 0, y: 0 } },
    });
    expect(parseFragment(text, types)?.positions).toEqual({ "/a": { x: 1, y: 2 } });
  });
});

describe("pasteFragment", () => {
  it("round-trips a chain into the same network: names suffixed, wires follow the new names", () => {
    const fragment = throughClipboard(chain, chainLayout, "/", ["/src", "/k1", "/k2"]);
    const result = paste(chain, fragment, "/");
    expect(result.paths).toEqual(["/k3", "/k4", "/src1"]);
    expect(result.selection).toEqual({ nodes: ["/k3", "/k4", "/src1"], current: "/src1", wire: null });

    const after = applied(chain, result);
    expect(after.nodes["/k3"]).toEqual(knobs({ count: 7, dir: "cclock" }, { bypass: true }));
    // The network already had a display node: it keeps it.
    expect(after.nodes["/k4"]).toEqual(knobs({ title: "hi" }));
    expect(after.nodes["/k2"]?.flags.display).toBe(true);
    expect(after.wires).toContainEqual(wire("/src1", "/k3"));
    expect(after.wires).toContainEqual(wire("/k3", "/k4"));
    expect(after.wires).toHaveLength(4);
  });

  it("copies only the wires between selected nodes", () => {
    const fragment = throughClipboard(chain, chainLayout, "/", ["/k1", "/k2"]);
    const after = applied(chain, paste(chain, fragment, "/"));
    expect(after.wires.filter((candidate) => candidate.to.node === "/k3")).toEqual([]);
    expect(after.wires).toContainEqual(wire("/k3", "/k4"));
  });

  it("round-trips a subnet with its children", () => {
    const graph = graphOf(
      {
        "/src": node("source", { display: true }),
        "/sub": subnet(),
        "/sub/in1": subnetInput(1),
        "/sub/a": node("filter"),
        "/sub/b": node("filter", { display: true }),
      },
      [wire("/src", "/sub"), wire("/sub/in1", "/sub/a"), wire("/sub/a", "/sub/b")],
    );
    const layout: Layout = { "/sub": { x: 0, y: 100 }, "/sub/in1": { x: 5, y: 5 }, "/sub/a": { x: 5, y: 85 }, "/sub/b": { x: 5, y: 165 } };
    const fragment = throughClipboard(graph, layout, "/", ["/sub"]);
    const result = paste(graph, fragment, "/", layout, { x: 300, y: 300 });
    expect(result.paths).toEqual(["/sub1"]);

    const after = applied(graph, result);
    expect(after.nodes["/sub1"]).toEqual(graph.nodes["/sub"]);
    expect(after.nodes["/sub1/in1"]).toEqual(graph.nodes["/sub/in1"]);
    expect(after.nodes["/sub1/a"]).toEqual(graph.nodes["/sub/a"]);
    expect(after.nodes["/sub1/b"]).toEqual(graph.nodes["/sub/b"]);
    expect(after.wires).toContainEqual(wire("/sub1/in1", "/sub1/a"));
    expect(after.wires).toContainEqual(wire("/sub1/a", "/sub1/b"));
    // The outer wire into /sub was not copied.
    expect(after.wires.filter((candidate) => candidate.to.node === "/sub1")).toEqual([]);
    // Inner positions are kept as they were; the subnet lands at the corner.
    expect(result.layout["/sub1"]).toEqual({ x: 300, y: 300 });
    expect(result.layout["/sub1/a"]).toEqual({ x: 5, y: 85 });
  });

  it("pastes into another network, keeping display there when it is empty", () => {
    const graph = graphOf({ "/a": node("source"), "/b": node("filter", { display: true }), "/other": subnet() }, [wire("/a", "/b")]);
    const fragment = throughClipboard(graph, {}, "/", ["/a", "/b"]);
    const result = paste(graph, fragment, "/other");
    expect(result.paths).toEqual(["/other/a", "/other/b"]);
    const after = applied(graph, result);
    expect(after.nodes["/other/b"]?.flags).toEqual({ display: true });
    expect(after.nodes["/other/a"]?.flags).toEqual({});
    expect(after.wires).toContainEqual(wire("/other/a", "/other/b"));
    expect(after.nodes["/b"]?.flags).toEqual({ display: true });
  });

  it("pastes a fragment copied inside a subnet into the root", () => {
    const graph = graphOf({ "/net": subnet(), "/net/a": node("source"), "/net/b": node("filter") }, [wire("/net/a", "/net/b")]);
    const fragment = throughClipboard(graph, {}, "/net", ["/net/a", "/net/b"]);
    const after = applied(graph, paste(graph, fragment, "/"));
    expect(after.nodes["/a"]).toBeDefined();
    expect(after.wires).toContainEqual(wire("/a", "/b"));
  });

  it("suffixes names that clash, as core names them", () => {
    const graph = graphOf({ "/blur1": node("filter"), "/blur2": node("filter"), "/src": node("source") });
    const fragment = throughClipboard(graphOf({ "/blur1": node("source"), "/x": node("filter") }, [wire("/blur1", "/x")]), {}, "/", [
      "/blur1",
      "/x",
    ]);
    const result = paste(graph, fragment, "/");
    expect(result.paths).toEqual(["/blur3", "/x"]);
    expect(applied(graph, result).wires).toEqual([wire("/blur3", "/x")]);
  });

  it("places the block under the cursor, keeping its relative layout", () => {
    const fragment = throughClipboard(chain, chainLayout, "/", ["/k1", "/k2"]);
    const corner = cornerUnderCursor(fragment, { x: 1000, y: 1000 });
    // The block spans 40 + NODE_WIDTH by 80 + NODE_HEIGHT.
    expect(corner).toEqual({ x: 1000 - (40 + NODE_WIDTH) / 2, y: 1000 - (80 + NODE_HEIGHT) / 2 });
    const result = paste(chain, fragment, "/", chainLayout, corner);
    expect(result.layout["/k3"]).toEqual(corner);
    expect(result.layout["/k4"]).toEqual({ x: corner.x + 40, y: corner.y + 80 });
    expect(result.layout["/k1"]).toEqual(chainLayout["/k1"]);
  });

  it("leaves out nodes of unknown types with their wires, and undeclared parms", () => {
    const text = JSON.stringify({
      format: "lovely-nodes",
      version: 1,
      nodes: {
        "/a": { type: "test::source::v1" },
        "/alien": { type: "elsewhere::thing::v1" },
        "/k": { type: "test::knobs::v1", parms: { count: 2, extra: "x" } },
      },
      wires: [wire("/alien", "/k"), wire("/a", "/k", 1)],
    });
    const fragment = parseFragment(text, types);
    if (fragment === null) throw new Error("did not parse");
    const after = applied(chain, paste(chain, fragment, "/"));
    expect(Object.keys(after.nodes)).not.toContain("/alien");
    expect(after.nodes["/k"]).toEqual(knobs({ count: 2 }));
    expect(after.wires).toContainEqual(wire("/a", "/k", 1));
  });

  it("keeps parms holding an expression, on every kind (ADR 0023)", () => {
    const expressions = {
      count: { expr: "(ch ../src/count)" },
      gain: { expr: "" },
      title: { expr: "(ch title2)" },
      loop: { expr: "1" },
      dir: { expr: "x" },
    };
    const graph = graphOf({ "/k": knobs(expressions, { display: true }) }, []);
    const fragment = throughClipboard(graph, {}, "/", ["/k"]);
    const after = applied(graph, paste(graph, fragment, "/"));
    expect(after.nodes["/k1"]?.parms).toEqual(expressions);
  });

  it("drops an expression on a subnet's inputs, which only a plain number can fix at creation", () => {
    const text = JSON.stringify({
      format: "lovely-nodes",
      version: 1,
      nodes: { "/net": { type: "core::subnet::v1", parms: { inputs: { expr: "5" }, outputs: 2 } } },
      wires: [],
    });
    const fragment = parseFragment(text, types);
    if (fragment === null) throw new Error("did not parse");
    const after = applied(chain, paste(chain, fragment, "/"));
    expect(after.nodes["/net"]?.parms).toEqual({ inputs: 4, outputs: 2 });
  });

  it("is null when core would refuse the transaction", () => {
    // A loop: loadGraph accepts it, wire/connect refuses it.
    const text = JSON.stringify({
      format: "lovely-nodes",
      version: 1,
      nodes: { "/a": { type: "test::filter::v1" }, "/b": { type: "test::filter::v1" } },
      wires: [wire("/a", "/b"), wire("/b", "/a")],
    });
    const fragment = parseFragment(text, types);
    if (fragment === null) throw new Error("did not parse");
    expect(pasteFragment({ graph: chain, types, fragment, network: "/", layout: {}, corner: { x: 0, y: 0 } })).toBeNull();
  });

  it("is one history entry: undo removes everything pasted", () => {
    const store = createStore({ graph: chain, types });
    const editorStore = createEditorStore({ store, types: types });
    const fragment = throughClipboard(chain, chainLayout, "/", ["/src", "/k1", "/k2"]);
    expect(editorStore.dispatch({ type: "graph/edit", commands: paste(chain, fragment, "/").transaction }).ok).toBe(true);
    editorStore.undo();
    expect(store.getGraph()).toEqual(chain);
    expect(editorStore.canUndo()).toBe(false);
  });
});

describe("cornerUnderCursor", () => {
  it("centres one node box on the cursor when there are no positions", () => {
    const fragment: Fragment = { graph: graphOf({ "/a": node("source") }), positions: {} };
    expect(cornerUnderCursor(fragment, { x: 0, y: 0 })).toEqual({ x: -NODE_WIDTH / 2, y: -NODE_HEIGHT / 2 });
  });
});
