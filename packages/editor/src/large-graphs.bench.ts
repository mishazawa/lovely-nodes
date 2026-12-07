// Benchmarks of the editor on one large network (`npm run bench`; not part of `npm test`).
// The synthetic graph comes from core's test helpers, shared by relative path.
import { createStore, validate, type Path } from "@lovely-nodes/core";
import { test } from "vitest";
import { syntheticGraph, syntheticTypes } from "../../core/src/test/synthetic-graph.js";
import { EMPTY_BOXES_AND_NOTES } from "./boxes-notes.js";
import { createEditorStore } from "./editor-store.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, scene } from "./scene.js";
import { initialView } from "./view.js";

const SIZES = [500, 2000, 5000] as const;
const COLUMNS = 40;
const NONE = { shift: false, alt: false, cmd: false };

/** Every node on a grid, in path order. */
function gridLayout(paths: readonly Path[]): Layout {
  const layout: Record<Path, Point> = {};
  paths.forEach((path, index) => {
    layout[path] = { x: (index % COLUMNS) * 200, y: Math.floor(index / COLUMNS) * 80 };
  });
  return layout;
}

for (const size of SIZES) {
  test(`editor, ${String(size)} nodes in one network`, async ({ bench }) => {
    const { graph } = syntheticGraph(size, { subnets: false });
    const layout = gridLayout(Object.keys(graph.nodes));
    const problems = validate(graph, syntheticTypes);

    // A node drag running in the editor store: each iteration is one pointer/move step.
    const store = createStore({ graph, types: syntheticTypes });
    const editorStore = createEditorStore({
      store,
      types: syntheticTypes,
      data: { layout, boxes: EMPTY_BOXES_AND_NOTES, navigation: { network: "/", views: {} } },
    });
    const dragged = layout[Object.keys(graph.nodes)[0] as Path] as Point;
    const press = { x: dragged.x + 60, y: dragged.y + 15 };
    const down = editorStore.dispatch({ type: "pointer/down", point: press, modifiers: NONE });
    if (!down.ok || editorStore.getGesture()?.drag.kind !== "nodes") throw new Error("the press did not start a node drag");
    let step = 0;

    await bench.compare(
      bench("scene()", () => {
        scene({ graph, types: syntheticTypes, layout, view: initialView(), selection: EMPTY_SELECTION, problems });
      }),
      bench("pointer/move step of a node drag (editor store)", () => {
        step++;
        editorStore.dispatch({ type: "pointer/move", point: { x: press.x + (step % 50), y: press.y }, modifiers: NONE, time: step * 16 });
      }),
      // What one step costs with the network view: the step, then the scene it draws (shared with the next step).
      bench("pointer/move step of a node drag, with the view's scene", () => {
        step++;
        editorStore.dispatch({ type: "pointer/move", point: { x: press.x + (step % 50), y: press.y }, modifiers: NONE, time: step * 16 });
        editorStore.getScene();
      }),
    );
  });
}
