import { createStore, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { SubnetEdit } from "../collapse-selection.js";
import { type HistoryChange } from "../editor-history.js";
import { putBackBoxes } from "../history-entry.js";
import { historyOver } from "./history-over.js";
import type { BoxesAndNotes } from "../boxes-notes.js";
import { followBoxesAndNotesEvents } from "../boxes-notes-follow.js";
import { boxesChange, restorePositions } from "../history.js";
import { followLayoutEvents, type Layout } from "../layout.js";
import { followNavigation, type Navigation } from "../navigation.js";

/**
 * The network view's bookkeeping without the DOM: a store and editor history, a layout
 * that follows the store's renames and the positions undo and redo hand back, and the
 * current network and boxes and notes following the store as the view does. `apply` dispatches a collapse or
 * extract as the view does.
 */
export function editorHarness(
  graph: Graph,
  types: NodeTypeRegistry,
  layout: Layout,
  network: Path = "/",
  boxes: BoxesAndNotes = {},
) {
  const store = createStore({ graph, types });
  const history = historyOver(store, types);
  let currentLayout = layout;
  let currentBoxes = boxes;
  let navigation: Navigation = { network, views: {} };
  const changes: HistoryChange[] = [];
  store.subscribe((batch) => {
    currentLayout = followLayoutEvents(currentLayout, batch.events);
    currentBoxes = followBoxesAndNotesEvents(currentBoxes, batch.events);
    navigation = followNavigation(navigation, batch.events, batch.graph);
  });
  history.subscribe((change) => {
    changes.push(change);
    currentLayout = restorePositions(currentLayout, change.positions);
    if (change.boxes !== undefined) currentBoxes = putBackBoxes(currentBoxes, change.boxes, store.getGraph());
  });

  function apply(edit: SubnetEdit): void {
    if (!edit.ok) throw new Error(`plan failed: ${edit.error.type}`);
    currentLayout = restorePositions(currentLayout, edit.layout.after);
    const before = currentBoxes;
    const result = history.dispatch(edit.commands, edit.layout, () => boxesChange(before, currentBoxes));
    if (!result.ok) throw new Error(`dispatch refused: ${result.error.type}`);
    currentLayout = restorePositions(currentLayout, edit.layout.after);
  }

  return {
    store,
    history,
    changes,
    apply,
    layout: () => currentLayout,
    boxes: () => currentBoxes,
    network: () => navigation.network,
    enter: (path: Path) => {
      navigation = { ...navigation, network: path };
    },
  };
}
