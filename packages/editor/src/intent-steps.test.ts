import { describe, expect, it } from "vitest";
import { initialEditorState } from "./editor-state.js";
import { intentStep } from "./intent-steps.js";
import { selectNode } from "./selection.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { subnet, subnetTypes as types } from "./test/subnet-fixtures.js";

const graph = graphOf({ "/src": node("source"), "/f": node("filter"), "/net": subnet(), "/net/a": node("source") }, [wire("/src", "/f")]);
const state = initialEditorState(graph);
const input = { state, graph, types };

describe("intentStep (pure)", () => {
  it("plans a graph change as a transaction and the state after it, without touching the graph", () => {
    const result = intentStep({ ...input, state: { ...state, selection: selectNode("/f") } }, {
      type: "node/add",
      nodeType: "test::filter::v1",
      at: { x: 0, y: 300 },
    });
    expect(result.transaction?.[0]).toMatchObject({ type: "node/create", parent: "/" });
    expect(result.state.selection.nodes).toHaveLength(1);
    expect(result.message).toBeNull();
  });

  it("changes only the state for selection and navigation", () => {
    const all = intentStep(input, { type: "selection/all" });
    expect(all.transaction).toBeNull();
    expect(all.state.selection.nodes).toEqual(["/f", "/net", "/src"]);
    const entered = intentStep(input, { type: "network/enter", path: "/net" });
    expect(entered.state.navigation.network).toBe("/net");
    expect(entered.state.overlay).toBeNull();
  });

  it("returns the state itself with a message for a refusal, and without one for nothing to do", () => {
    const refused = intentStep(input, { type: "selection/set", nodes: ["/net/a"] });
    expect(refused.state).toBe(state);
    expect(refused.message).not.toBeNull();
    const nothing = intentStep(input, { type: "network/up" });
    expect(nothing).toEqual({ state, transaction: null, message: null });
    expect(intentStep(input, { type: "network/enter", path: "/src" }).state).toBe(state);
    expect(intentStep(input, { type: "graph/edit", commands: [] }).transaction).toBeNull();
  });

  it("rename trims the name and refuses an invalid one", () => {
    expect(intentStep(input, { type: "node/rename", path: "/f", name: " blur " }).transaction).toEqual([
      { type: "node/rename", path: "/f", name: "blur" },
    ]);
    expect(intentStep(input, { type: "node/rename", path: "/f", name: "a/b" }).message).toBe('"a/b" is not a valid node name');
  });

  it("box/create without a point puts an empty box at the network's origin", () => {
    const result = intentStep(input, { type: "box/create" });
    const created = Object.values(result.state.boxes["/"]?.boxes ?? {})[0];
    expect(created?.rect.x).toBeLessThanOrEqual(0);
  });
});
