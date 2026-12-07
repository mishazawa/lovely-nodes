import { createStore, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { BoxesAndNotes } from "../boxes-notes.js";
import { createEditorStore } from "../editor-store.js";
import type { Layout } from "../layout.js";

/**
 * An editor store over a new core store, started from `layout`, `boxes` and
 * `network`, with what tests read from it: the layout, boxes and notes and
 * current network of its state, and the message of its latest notification
 * (the undo note). `collapse` and `extract` dispatch the intents the view does.
 */
export function editorHarness(
  graph: Graph,
  types: NodeTypeRegistry,
  layout: Layout,
  network: Path = "/",
  boxes: BoxesAndNotes = {},
) {
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({ store, types, data: { layout, boxes, navigation: { network, views: {} } } });
  let message: string | null = null;
  editorStore.subscribe((notification) => {
    message = notification.message;
  });

  function expectOk(result: { ok: boolean; message: string | null }): void {
    if (!result.ok) throw new Error(`refused: ${result.message ?? ""}`);
  }

  return {
    store,
    editorStore,
    /** Selects `paths` (of the current network) and collapses them into a subnet. */
    collapse: (paths: readonly Path[]): void => {
      expectOk(editorStore.dispatch({ type: "selection/set", nodes: paths }));
      expectOk(editorStore.dispatch({ type: "selection/collapse" }));
    },
    extract: (path: Path): void => expectOk(editorStore.dispatch({ type: "subnet/extract", path })),
    layout: () => editorStore.getState().layout,
    boxes: () => editorStore.getState().boxes,
    network: () => editorStore.getState().navigation.network,
    enter: (path: Path): void => expectOk(editorStore.dispatch({ type: "network/go", path })),
    /** The message of the latest notification (an undo or redo's note), or null. */
    message: () => message,
  };
}
