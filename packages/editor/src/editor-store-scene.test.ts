import { createStore } from "@lovely-nodes/core";
import { describe, expect, it, vi } from "vitest";
import { createEditorStore } from "./editor-store.js";
import * as sceneModule from "./scene.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";

vi.mock("./scene.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("./scene.js")>();
  return { ...original, scene: vi.fn(original.scene) };
});

const NONE = { shift: false, alt: false, cmd: false };

function dragSetup() {
  // /lone is a filter with an empty required input: a problem the scene marks.
  const graph = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }), "/lone": node("filter") }, [wire("/src", "/f")]);
  const layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/lone": { x: 300, y: 0 } };
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({ store, types, data: { layout, boxes: {}, navigation: { network: "/", views: {} } } });
  // Draw on every notification, as the network view does.
  editorStore.subscribe(() => editorStore.getScene());
  return editorStore;
}

describe("the editor store's scene", () => {
  it("marks problems, so the view draws the store's scene", () => {
    const editorStore = dragSetup();
    const lone = editorStore.getScene().nodes.find((n) => n.path === "/lone");
    expect(lone?.problems.map((p) => p.type)).toEqual(["empty-input"]);
    expect(editorStore.getScene()).toBe(editorStore.getScene());
  });

  it("is built once per pointer/move step of a node drag, shared by the view and the next step", () => {
    const editorStore = dragSetup();
    const press = { x: 60, y: 115 };
    expect(editorStore.dispatch({ type: "pointer/down", point: press, modifiers: NONE }).ok).toBe(true);
    expect(editorStore.getGesture()?.drag.kind).toBe("nodes");
    const built = vi.mocked(sceneModule.scene);
    for (let step = 1; step <= 3; step++) {
      built.mockClear();
      editorStore.dispatch({ type: "pointer/move", point: { x: press.x + 10 * step, y: press.y }, modifiers: NONE, time: step * 16 });
      expect(built).toHaveBeenCalledTimes(1);
    }
    expect(editorStore.getState().layout["/f"]).toEqual({ x: 30, y: 100 });
  });
});
