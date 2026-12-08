import { createStore, validate } from "@lovely-nodes/core";
import { describe, expect, it, vi } from "vitest";
import type { AdapterProblem } from "./adapter-problem.js";
import { createEditorStore, type EditorNotification } from "./editor-store.js";
import { saveSceneFile } from "./scene-file.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";

vi.mock("@lovely-nodes/core", async (importOriginal) => {
  const original = await importOriginal<typeof import("@lovely-nodes/core")>();
  return { ...original, validate: vi.fn(original.validate) };
});

const NONE = { shift: false, alt: false, cmd: false };

/** `/src` → `/f` (display); `/lone` is a filter with its required input empty, a problem of `validate`. */
function setup() {
  const graph = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }), "/lone": node("filter") }, [wire("/src", "/f")]);
  const layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/lone": { x: 300, y: 0 } };
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({ store, types, data: { layout, boxes: {}, navigation: { network: "/", views: {} } } });
  const notifications: EditorNotification[] = [];
  editorStore.subscribe((notification) => notifications.push(notification));
  return { store, editorStore, notifications };
}

const cookError: AdapterProblem = { type: "adapter", path: "/f", severity: "error", message: "cook failed: no frames" };
const slow: AdapterProblem = { type: "adapter", path: "/src", severity: "warning", message: "slow source", parm: "file" };

function problemsAt(editorStore: ReturnType<typeof setup>["editorStore"], path: string) {
  return editorStore.getScene().nodes.find((each) => each.path === path)?.problems;
}

describe("the host's problems in the editor store (ADR 0024)", () => {
  it("has validate's problems alone before the host supplies any", () => {
    const { store, editorStore } = setup();
    expect(editorStore.getProblems()).toEqual(validate(store.getGraph(), types));
    expect(editorStore.getProblems()).toBe(editorStore.getProblems());
  });

  it("shows them after validate's, on the scene's nodes, with one problems:changed notification", () => {
    const { editorStore, notifications } = setup();
    const sceneBefore = editorStore.getScene();
    editorStore.setProblems([cookError, slow]);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.events).toEqual([{ type: "problems:changed" }]);
    expect(notifications[0]?.message).toBeNull();
    expect(notifications[0]?.state).toBe(editorStore.getState());
    expect(editorStore.getProblems()).toEqual([{ type: "empty-input", path: "/lone", input: 0 }, cookError, slow]);
    expect(editorStore.getScene()).not.toBe(sceneBefore);
    expect(problemsAt(editorStore, "/f")).toEqual([cookError]);
    expect(problemsAt(editorStore, "/src")).toEqual([slow]);
    expect(problemsAt(editorStore, "/lone")?.map((problem) => problem.type)).toEqual(["empty-input"]);
  });

  it("is already in place when a listener draws from the notification", () => {
    const { editorStore } = setup();
    const seen: unknown[] = [];
    editorStore.subscribe(() => seen.push(problemsAt(editorStore, "/f")));
    editorStore.setProblems([cookError]);
    expect(seen).toEqual([[cookError]]);
  });

  it("replaces the list as a whole, and an empty list clears it", () => {
    const { editorStore, notifications } = setup();
    editorStore.setProblems([cookError, slow]);
    editorStore.setProblems([slow]);
    expect(problemsAt(editorStore, "/f")).toEqual([]);
    expect(problemsAt(editorStore, "/src")).toEqual([slow]);
    editorStore.setProblems([]);
    expect(editorStore.getProblems().map((problem) => problem.type)).toEqual(["empty-input"]);
    expect(notifications.map((notification) => notification.events.map((event) => event.type))).toEqual([
      ["problems:changed"],
      ["problems:changed"],
      ["problems:changed"],
    ]);
  });

  it("notifies nothing for a list equal to the one it holds", () => {
    const { editorStore, notifications } = setup();
    editorStore.setProblems([]);
    editorStore.setProblems([cookError]);
    const scene = editorStore.getScene();
    editorStore.setProblems([{ ...cookError }]);
    expect(notifications).toHaveLength(1);
    expect(editorStore.getScene()).toBe(scene);
  });

  it("keeps its own copy of the list", () => {
    const { editorStore } = setup();
    const mine = [cookError];
    editorStore.setProblems(mine);
    mine.push(slow);
    expect(problemsAt(editorStore, "/src")).toEqual([]);
  });

  it("keeps them through graph changes, undo and a renamed node, never moving or saving them", () => {
    const { store, editorStore } = setup();
    editorStore.setProblems([cookError]);
    expect(editorStore.canUndo()).toBe(false);
    expect(editorStore.dispatch({ type: "flag/set", path: "/f", flag: "bypass", value: true }).ok).toBe(true);
    expect(problemsAt(editorStore, "/f")).toEqual([cookError]);
    expect(editorStore.undo()).toBe(true);
    expect(problemsAt(editorStore, "/f")).toEqual([cookError]);
    expect(editorStore.canUndo()).toBe(false);

    expect(editorStore.dispatch({ type: "node/rename", path: "/f", name: "g" }).ok).toBe(true);
    // The host owns them: one for a path that names no node is kept but shown nowhere.
    expect(editorStore.getProblems()).toContainEqual(cookError);
    expect(problemsAt(editorStore, "/g")).toEqual([]);
    expect(JSON.stringify(saveSceneFile(store.getGraph(), editorStore.getData()))).not.toContain("cook failed");

    editorStore.replace(graphOf({ "/f": node("source", { display: true }) }), { layout: {}, boxes: {}, navigation: { network: "/", views: {} } });
    expect(problemsAt(editorStore, "/f")).toEqual([cookError]);
  });

  it("runs validate once per graph, however often the host's list changes", () => {
    const { editorStore } = setup();
    editorStore.getScene();
    const validated = vi.mocked(validate);
    validated.mockClear();
    editorStore.setProblems([cookError]);
    editorStore.getScene();
    editorStore.setProblems([slow]);
    editorStore.getScene();
    editorStore.getProblems();
    expect(validated).not.toHaveBeenCalled();
  });

  it("takes them while a gesture runs, which goes on", () => {
    const { editorStore, notifications } = setup();
    expect(editorStore.dispatch({ type: "pointer/down", point: { x: 60, y: 115 }, modifiers: NONE }).ok).toBe(true);
    expect(editorStore.getGesture()?.drag.kind).toBe("nodes");
    notifications.length = 0;
    editorStore.setProblems([cookError]);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.gesture).toBe(editorStore.getGesture());
    expect(editorStore.getGesture()?.drag.kind).toBe("nodes");
    expect(problemsAt(editorStore, "/f")).toEqual([cookError]);
    editorStore.dispatch({ type: "pointer/move", point: { x: 90, y: 115 }, modifiers: NONE, time: 16 });
    editorStore.dispatch({ type: "pointer/up", point: { x: 90, y: 115 }, modifiers: NONE });
    expect(editorStore.getState().layout["/f"]).toEqual({ x: 30, y: 100 });
    expect(problemsAt(editorStore, "/f")).toEqual([cookError]);
  });
});
