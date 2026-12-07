import { describe, expect, it } from "vitest";
import { diffEditorStates } from "./editor-diff.js";
import { EMPTY_EDITOR_DATA } from "./editor-section.js";
import { initialEditorState, type EditorState } from "./editor-state.js";
import { enterSubnet, goUp, jumpTo } from "./navigation.js";
import { currentView, frameStep, hasCurrentView, moveStep, panStep, withView, zoomStep } from "./navigation-steps.js";
import { EMPTY_SELECTION } from "./scene.js";
import { selectNode } from "./selection.js";
import { graphOf, node } from "./test/fixtures.js";
import { subnet } from "./test/subnet-fixtures.js";

const graph = graphOf({ "/src": node("source"), "/net": subnet(), "/net/a": node("source") });

function framedState(): EditorState {
  const data = { ...EMPTY_EDITOR_DATA, navigation: { network: "/", views: { "/": { x: 10, y: 20, scale: 1 } } } };
  return { ...initialEditorState(graph, data), selection: selectNode("/src") };
}

/** The fields of `after` that are not the same objects as in `before`. */
function changedFields(before: EditorState, after: EditorState): string[] {
  const keys = Object.keys(after) as (keyof EditorState)[];
  return keys.filter((key) => before[key] !== after[key]);
}

describe("currentView", () => {
  it("is the current network's stored view", () => {
    expect(currentView(framedState())).toEqual({ network: "/", x: 10, y: 20, scale: 1 });
    expect(hasCurrentView(framedState())).toBe(true);
  });

  it("is the unframed start view when the network has none yet", () => {
    const state = initialEditorState(graph);
    expect(currentView(state)).toEqual({ network: "/", x: 0, y: 0, scale: 1 });
    expect(hasCurrentView(state)).toBe(false);
  });
});

describe("pan and zoom steps", () => {
  it("pan changes only the navigation and gives view:changed", () => {
    const before = framedState();
    const after = panStep(before, 5, -3);
    expect(changedFields(before, after)).toEqual(["navigation"]);
    expect(currentView(after)).toEqual({ network: "/", x: 15, y: 17, scale: 1 });
    expect(diffEditorStates(before, after).events).toEqual([{ type: "view:changed" }]);
  });

  it("zoom changes only the navigation and gives view:changed", () => {
    const before = framedState();
    const after = zoomStep(before, { x: 10, y: 20 }, 2);
    expect(changedFields(before, after)).toEqual(["navigation"]);
    expect(currentView(after)).toEqual({ network: "/", x: 10, y: 20, scale: 2 });
    expect(diffEditorStates(before, after).events).toEqual([{ type: "view:changed" }]);
  });

  it("frame stores a view for a network that had none, keeping the other networks' views", () => {
    const before = { ...framedState(), navigation: { network: "/net", views: { "/": { x: 10, y: 20, scale: 1 } } } };
    const after = frameStep(before, { x: 0, y: 0, width: 100, height: 50 }, { width: 400, height: 300 });
    expect(hasCurrentView(after)).toBe(true);
    expect(after.navigation.views["/"]).toEqual({ x: 10, y: 20, scale: 1 });
    expect(diffEditorStates(before, after).events).toEqual([{ type: "view:changed" }]);
  });

  it("a step that lands on the stored view returns the state itself", () => {
    const state = framedState();
    expect(panStep(state, 0, 0)).toBe(state);
    expect(withView(state, currentView(state))).toBe(state);
  });
});

describe("moveStep", () => {
  it("entering a subnet gives network:changed and empties the selection", () => {
    const before = { ...framedState(), selectedItem: { type: "note" as const, id: "note1" } };
    const after = moveStep(before, enterSubnet(graph, "/net"));
    expect(after.navigation).toEqual({ network: "/net", views: before.navigation.views });
    expect(after.selection).toEqual(EMPTY_SELECTION);
    expect(after.selectedItem).toBeNull();
    expect(diffEditorStates(before, after).events).toEqual([
      { type: "network:changed", network: "/net" },
      { type: "selection:changed" },
    ]);
  });

  it("going up selects the subnet just left, and the network's view comes back", () => {
    const inside = moveStep(framedState(), enterSubnet(graph, "/net"));
    const after = moveStep(inside, goUp(graph, "/net"));
    expect(after.selection).toEqual(selectNode("/net"));
    expect(currentView(after)).toEqual({ network: "/", x: 10, y: 20, scale: 1 });
  });

  it("no move leaves the state as it is", () => {
    const state = framedState();
    expect(moveStep(state, jumpTo(graph, "/", "/"))).toBe(state);
  });
});
