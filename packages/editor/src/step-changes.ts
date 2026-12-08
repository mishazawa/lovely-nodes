import type { Graph, Path } from "@lovely-nodes/core";
import { layoutEveryNetwork } from "./auto-layout.js";
import type { BoxesAndNotes, NetworkBoxesAndNotes } from "./boxes-notes.js";
import type { EditorState } from "./editor-state.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import { overlayAppearances } from "./node-appearance.js";

/**
 * The state after a one-shot step: `followed` (the state before the step,
 * `before`, followed through the step's transaction) with what the step
 * itself changed from `before` to `stepped` laid over it:
 * - the positions it set (by path: a planned position wins over the one a
 *   rename carried along, e.g. the children of an extracted subnet);
 * - the boxes and notes of each network it changed;
 * - the appearance of each node it changed (by path);
 * - the navigation, the selection, the selected box or note and the overlay,
 *   each as the step left it when it changed it (in terms of the graph after
 *   the transaction, e.g. a new subnet selected).
 * Then every node still without a position is auto-laid out. Returns
 * `followed` itself when the step changed nothing and nothing needs a position.
 */
export function withStepChanges(before: EditorState, stepped: EditorState, followed: EditorState, graph: Graph): EditorState {
  const layout = layoutEveryNetwork(graph, overlayLayout(followed.layout, before.layout, stepped.layout));
  const boxes = overlayBoxes(followed.boxes, before.boxes, stepped.boxes);
  const appearance = overlayAppearances(followed.appearance, before.appearance, stepped.appearance);
  const navigation = stepped.navigation === before.navigation ? followed.navigation : stepped.navigation;
  const selection = stepped.selection === before.selection ? followed.selection : stepped.selection;
  const selectedItem = stepped.selectedItem === before.selectedItem ? followed.selectedItem : stepped.selectedItem;
  const overlay = stepped.overlay === before.overlay ? followed.overlay : stepped.overlay;
  if (
    layout === followed.layout &&
    boxes === followed.boxes &&
    appearance === followed.appearance &&
    navigation === followed.navigation &&
    selection === followed.selection &&
    selectedItem === followed.selectedItem &&
    overlay === followed.overlay
  ) {
    return followed;
  }
  return { layout, boxes, appearance, navigation, selection, selectedItem, overlay };
}

function overlayLayout(followed: Layout, before: Layout, stepped: Layout): Layout {
  if (stepped === before) return followed;
  let next: Record<Path, Point> | null = null;
  for (const path of new Set([...Object.keys(before), ...Object.keys(stepped)])) {
    const position = stepped[path];
    if (position === before[path]) continue;
    next ??= { ...followed };
    if (position === undefined) delete next[path];
    else next[path] = position;
  }
  return next ?? followed;
}

function overlayBoxes(followed: BoxesAndNotes, before: BoxesAndNotes, stepped: BoxesAndNotes): BoxesAndNotes {
  if (stepped === before) return followed;
  let next: Record<Path, NetworkBoxesAndNotes> | null = null;
  for (const network of new Set([...Object.keys(before), ...Object.keys(stepped)])) {
    const items = stepped[network];
    if (items === before[network]) continue;
    next ??= { ...followed };
    if (items === undefined) delete next[network];
    else next[network] = items;
  }
  return next ?? followed;
}
