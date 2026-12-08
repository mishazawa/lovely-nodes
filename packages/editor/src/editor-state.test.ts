import { describe, expect, it } from "vitest";
import { EMPTY_EDITOR_DATA } from "./editor-section.js";
import { editorDataOf, initialEditorState } from "./editor-state.js";
import { EMPTY_SELECTION } from "./scene.js";
import { graphOf, node } from "./test/fixtures.js";
import { subnet } from "./test/subnet-fixtures.js";

const graph = graphOf({ "/src": node("source"), "/net": subnet(), "/net/a": node("source") });

describe("initialEditorState", () => {
  it("gives every node a position, selects nothing and opens nothing", () => {
    const state = initialEditorState(graph);
    expect(Object.keys(state.layout).sort()).toEqual(["/net", "/net/a", "/src"]);
    expect(state.selection).toBe(EMPTY_SELECTION);
    expect(state.selectedItem).toBeNull();
    expect(state.overlay).toBeNull();
    expect(state.navigation.network).toBe("/");
  });

  it("starts from the given data, keeping its positions and its network", () => {
    const data = { ...EMPTY_EDITOR_DATA, layout: { "/src": { x: 5, y: 6 } }, navigation: { network: "/net", views: {} } };
    const state = initialEditorState(graph, data);
    expect(state.layout["/src"]).toEqual({ x: 5, y: 6 });
    expect(state.navigation.network).toBe("/net");
  });

  it("moves a current network that is gone up to the nearest one that exists", () => {
    const data = { ...EMPTY_EDITOR_DATA, navigation: { network: "/net/gone/deeper", views: {} } };
    expect(initialEditorState(graph, data).navigation.network).toBe("/net");
  });
});

describe("editorDataOf", () => {
  it("takes the saved slice: layout, boxes, appearance and navigation", () => {
    const state = initialEditorState(graph);
    expect(editorDataOf(state)).toEqual({ layout: state.layout, boxes: state.boxes, appearance: state.appearance, navigation: state.navigation });
  });
});
