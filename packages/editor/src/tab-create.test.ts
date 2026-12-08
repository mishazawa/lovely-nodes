import { createEditorStore } from "./editor-store.js";
import { DOT_TYPE, createStore } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import { EMPTY_SELECTION } from "./scene.js";
import { selectNode } from "./selection.js";
import { tabCreate, type TabCreateInput } from "./tab-create.js";
import { graphOf, node, subnetTypes, types, wire } from "./test/fixtures.js";
import { insertTypes } from "./test/insert-fixtures.js";

const graph = graphOf(
  { "/source1": node("source", { display: true }), "/filter1": node("filter"), "/a1": node("audio") },
  [wire("/source1", "/filter1")],
);

function input(overrides: Partial<TabCreateInput>): TabCreateInput {
  return {
    graph,
    types,
    nodeType: "test::filter::v1",
    network: "/",
    at: { x: 100, y: 200 },
    selection: selectNode("/filter1"),
    layout: {},
    ...overrides,
  };
}

describe("tabCreate", () => {
  it("creates the node with the next free name, wired to the selected node", () => {
    const result = tabCreate(input({}));
    expect(result.path).toBe("/filter2");
    expect(result.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "filter2" },
      { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/filter2", input: 0 } },
    ]);
    expect(result.selection).toEqual(selectNode("/filter2"));
  });

  it("wires the new node from the dragged wire's output, ignoring the selection", () => {
    const split = graphOf({ "/split1": node("split"), "/filter1": node("filter", { display: true }) }, []);
    const result = tabCreate(
      input({ graph: split, types: insertTypes, from: { node: "/split1", output: 1 }, selection: selectNode("/filter1") }),
    );
    expect(result.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "filter2" },
      { type: "wire/connect", from: { node: "/split1", output: 1 }, to: { node: "/filter2", input: 0 } },
    ]);
  });

  it("does not insert into the selected wire when opened from a dragged wire", () => {
    const result = tabCreate(input({ from: { node: "/filter1", output: 0 }, selection: { ...EMPTY_SELECTION, wire: { node: "/filter1", input: 0 } } }));
    expect(result.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "filter2" },
      { type: "wire/connect", from: { node: "/filter1", output: 0 }, to: { node: "/filter2", input: 0 } },
    ]);
  });

  it("gives the new node the display flag when the dragged wire leaves the display node", () => {
    const result = tabCreate(input({ from: { node: "/source1", output: 0 } }));
    expect(result.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "filter2", flags: { display: true } },
      { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter2", input: 0 } },
    ]);
    const store = createStore({ graph, types });
    expect(store.dispatch(result.transaction).ok).toBe(true);
    expect(store.getGraph().nodes["/filter2"]?.flags.display).toBe(true);
    expect(store.getGraph().nodes["/source1"]?.flags.display).toBeUndefined();
  });

  it("gives the new node the display flag when it is wired from the selected display node", () => {
    const result = tabCreate(input({ selection: selectNode("/source1") }));
    expect(result.transaction).toEqual([
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", name: "filter2", flags: { display: true } },
      { type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/filter2", input: 0 } },
    ]);
  });

  it("keeps display where it is when the wire is not connected or the node is a dot", () => {
    const unwired = tabCreate(input({ from: { node: "/source1", output: 0 }, nodeType: "test::source::v1" }));
    expect(unwired.transaction).toEqual([{ type: "node/create", nodeType: "test::source::v1", parent: "/", name: "source2" }]);
    const dot = tabCreate(input({ types: subnetTypes, from: { node: "/source1", output: 0 }, nodeType: DOT_TYPE }));
    expect(dot.transaction[0]).toEqual({ type: "node/create", nodeType: DOT_TYPE, parent: "/", name: "dot1" });
    const unwiredSelected = tabCreate(input({ selection: selectNode("/source1"), nodeType: "test::source::v1" }));
    expect(unwiredSelected.transaction).toEqual([{ type: "node/create", nodeType: "test::source::v1", parent: "/", name: "source2" }]);
  });

  it("centres the new node under the cursor", () => {
    const result = tabCreate(input({ layout: { "/filter1": { x: 0, y: 0 } } }));
    expect(result.layout).toEqual({
      "/filter1": { x: 0, y: 0 },
      "/filter2": { x: 100 - NODE_WIDTH / 2, y: 200 - NODE_HEIGHT / 2 },
    });
  });

  it("is one undo entry", () => {
    const store = createStore({ graph, types });
    const editorStore = createEditorStore({ store, types: types });
    const result = tabCreate(input({}));
    expect(editorStore.dispatch({ type: "graph/edit", commands: result.transaction }).ok).toBe(true);
    expect(store.getGraph().nodes["/filter2"]?.type).toBe("test::filter::v1");
    expect(store.getGraph().wires).toContainEqual(wire("/filter1", "/filter2"));

    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graph);
    expect(editorStore.canUndo()).toBe(false);
    expect(editorStore.redo()).toBe(true);
    expect(store.getGraph().nodes["/filter2"]).toBeDefined();
  });

  it("wires into the first input that accepts the selected node's output type", () => {
    const result = tabCreate(input({ nodeType: "test::overlay::v1", selection: selectNode("/source1") }));
    expect(result.transaction[1]).toEqual({
      type: "wire/connect",
      from: { node: "/source1", output: 0 },
      to: { node: "/overlay1", input: 0 },
    });
  });

  it("falls back to input 0 when no input accepts the type (a problem, never a refusal)", () => {
    const result = tabCreate(input({ selection: selectNode("/a1") }));
    expect(result.transaction[1]).toEqual({ type: "wire/connect", from: { node: "/a1", output: 0 }, to: { node: "/filter2", input: 0 } });
  });

  it("appends to the multi-input when that is the matching port", () => {
    const merged = tabCreate(input({ nodeType: "test::merge::v1", selection: selectNode("/source1") }));
    expect(merged.transaction[1]).toEqual({ type: "wire/connect", from: { node: "/source1", output: 0 }, to: { node: "/merge1", input: 0 } });
    // mix: fixed input 0 takes video, the multi-input (inputs 1, 2, …) takes audio.
    const mixedAudio = tabCreate(input({ nodeType: "test::mix::v1", selection: selectNode("/a1") }));
    expect(mixedAudio.transaction[1]).toEqual({ type: "wire/connect", from: { node: "/a1", output: 0 }, to: { node: "/mix1", input: 1 } });
    const mixedVideo = tabCreate(input({ nodeType: "test::mix::v1", selection: selectNode("/source1") }));
    expect(mixedVideo.transaction[1]).toMatchObject({ to: { node: "/mix1", input: 0 } });

    const store = createStore({ graph, types });
    const editorStore = createEditorStore({ store, types: types });
    expect(editorStore.dispatch({ type: "graph/edit", commands: mixedAudio.transaction }).ok).toBe(true);
    expect(store.getGraph().wires).toContainEqual(wire("/a1", "/mix1", 1));
    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graph);
  });

  it("creates the node alone without a selection, or when one side has no port", () => {
    expect(tabCreate(input({ selection: EMPTY_SELECTION })).transaction).toHaveLength(1);
    expect(tabCreate(input({ nodeType: "test::source::v1" })).transaction).toHaveLength(1);
    expect(tabCreate(input({ selection: selectNode("/gone") })).transaction).toHaveLength(1);
  });

  it("creates the node in the network the view shows", () => {
    const nested = graphOf({ "/net": node("source"), "/net/filter1": node("filter") });
    const result = tabCreate(input({ graph: nested, network: "/net", selection: selectNode("/net/filter1") }));
    expect(result.path).toBe("/net/filter2");
    expect(result.transaction[0]).toMatchObject({ parent: "/net", name: "filter2" });
    expect(tabCreate(input({ graph: nested, network: "/net", selection: selectNode("/net") })).transaction).toHaveLength(1);
  });

  it("creates a new subnet with 4 subnet inputs in a row at the top and one subnet output below, in one entry", () => {
    const store = createStore({ graph, types: subnetTypes });
    const editorStore = createEditorStore({ store, types: types });
    const result = tabCreate(input({ types: subnetTypes, nodeType: "core::subnet::v1" }));
    expect(result.path).toBe("/subnet1");
    expect(result.created).toEqual([
      "/subnet1",
      "/subnet1/subnet_output1",
      "/subnet1/subnet_input1",
      "/subnet1/subnet_input2",
      "/subnet1/subnet_input3",
      "/subnet1/subnet_input4",
    ]);
    expect(editorStore.dispatch({ type: "graph/edit", commands: result.transaction }).ok).toBe(true);
    const created = store.getGraph();
    expect(Object.keys(created.nodes).filter((path) => path.startsWith("/subnet1/"))).toHaveLength(5);
    for (const input of [1, 2, 3, 4]) {
      expect(created.nodes[`/subnet1/subnet_input${input}`]).toMatchObject({ type: "core::subnet_input::v1", parms: { input } });
    }
    expect(created.nodes["/subnet1/subnet_output1"]).toMatchObject({ type: "core::subnet_output::v1", parms: { output: 1 } });
    // Wired from the selected node into the subnet's first input, as any Tab create.
    expect(created.wires).toContainEqual(wire("/filter1", "/subnet1"));

    const inputs = [1, 2, 3, 4].map((n) => result.layout[`/subnet1/subnet_input${n}`]);
    const output = result.layout["/subnet1/subnet_output1"];
    expect(new Set(inputs.map((point) => point?.y)).size).toBe(1);
    expect(inputs.map((point) => point?.x ?? 0)).toEqual([...inputs.map((point) => point?.x ?? 0)].sort((a, b) => a - b));
    expect(output?.y).toBeGreaterThan(inputs[0]?.y ?? Infinity);

    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graph);
    expect(editorStore.canUndo()).toBe(false);
  });
});
