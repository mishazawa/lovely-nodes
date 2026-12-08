import { ROOT, type Graph, type NodeTypeRegistry, type Path, type StoreEvent } from "@lovely-nodes/core";
import { layoutEveryNetwork } from "./auto-layout.js";
import { itemsIn, type BoxesAndNotes, type NetworkItemRef } from "./boxes-notes.js";
import { followBoxesAndNotesEvents } from "./boxes-notes-follow.js";
import { fitEditorData } from "./editor-section.js";
import { editorDataOf, type EditorState, type Overlay } from "./editor-state.js";
import { followLayoutEvents } from "./layout.js";
import { followAppearanceEvents } from "./node-appearance.js";
import { followNavigation, isNetwork } from "./navigation.js";
import { EMPTY_SELECTION } from "./scene.js";
import { followSelection } from "./selection.js";

/**
 * Keeps the whole editor state in step with one batch of core's events, after
 * which `graph` is the store's graph:
 * - positions, boxes and notes, the navigation and the selection follow as
 *   `followLayoutEvents`, `followBoxesAndNotesEvents`, `followNavigation` and
 *   `followSelection` do (a rename re-keys, a delete keeps the position and
 *   drops the membership, a deleted current subnet sends the navigation up);
 *   appearances as `followAppearanceEvents` does (a rename re-keys, a delete drops);
 * - the selected box or note and what is open over the network are dropped
 *   when the current network was left or what they name is gone; a node menu
 *   or a node's name editor follows the node's rename;
 * - `graph:replaced` keeps the data of paths that still exist, empties the
 *   selection, closes what is open and goes to the root when the current
 *   network is gone;
 * - then every node with no position is auto-laid out.
 * Returns `state` itself when nothing changed.
 */
export function followEvents(
  state: EditorState,
  events: readonly StoreEvent[],
  graph: Graph,
  types: NodeTypeRegistry,
): EditorState {
  if (events.some((event) => event.type === "graph:replaced")) return followReplace(state, graph);
  const layout = layoutEveryNetwork(graph, followLayoutEvents(state.layout, events));
  const boxes = followBoxesAndNotesEvents(state.boxes, events);
  const appearance = followAppearanceEvents(state.appearance, events);
  const navigation = followNavigation(state.navigation, events, graph);
  const selection = followSelection(state.selection, events, graph, types);
  // A renamed current network is the same network; going up is leaving it.
  const left = navigation.network !== renamedPath(state.navigation.network, events);
  const selectedItem = left ? null : keptItem(state.selectedItem, boxes, navigation.network);
  const overlay = left ? null : followOverlay(state.overlay, events, graph, boxes, navigation.network);
  if (
    layout === state.layout &&
    boxes === state.boxes &&
    appearance === state.appearance &&
    navigation === state.navigation &&
    selection === state.selection &&
    selectedItem === state.selectedItem &&
    overlay === state.overlay
  ) {
    return state;
  }
  return { layout, boxes, appearance, navigation, selection, selectedItem, overlay };
}

function followReplace(state: EditorState, graph: Graph): EditorState {
  const fitted = fitEditorData(editorDataOf(state), graph);
  const network = isNetwork(graph, state.navigation.network) ? state.navigation.network : ROOT;
  return {
    layout: layoutEveryNetwork(graph, fitted.layout),
    boxes: fitted.boxes,
    appearance: fitted.appearance ?? {},
    navigation: { network, views: fitted.navigation.views },
    selection: EMPTY_SELECTION,
    selectedItem: null,
    overlay: null,
  };
}

/** Where `path` is after the renames in `events`, applied in order. */
function renamedPath(path: Path, events: readonly StoreEvent[]): Path {
  let current = path;
  for (const event of events) {
    if (event.type !== "node:renamed") continue;
    const found = event.renames.find((rename) => rename.from === current);
    if (found !== undefined) current = found.to;
  }
  return current;
}

/** `item` when it is still a box or note of `network`, else null. */
function keptItem(item: NetworkItemRef | null, boxes: BoxesAndNotes, network: Path): NetworkItemRef | null {
  if (item === null) return null;
  return hasItem(boxes, network, item) ? item : null;
}

function hasItem(boxes: BoxesAndNotes, network: Path, item: NetworkItemRef): boolean {
  const items = itemsIn(boxes, network);
  return item.type === "box" ? items.boxes[item.id] !== undefined : items.notes[item.id] !== undefined;
}

function followOverlay(
  overlay: Overlay | null,
  events: readonly StoreEvent[],
  graph: Graph,
  boxes: BoxesAndNotes,
  network: Path,
): Overlay | null {
  if (overlay === null) return overlay;
  if (overlay.type === "tab-menu") {
    // A menu opened from a dragged wire follows its output's node, and closes when that node is gone.
    const from = overlay.from;
    if (from === undefined) return overlay;
    const node = followNode(from.node, events, graph);
    if (node === null) return null;
    return node === from.node ? overlay : { ...overlay, from: { node, output: from.output } };
  }
  if (overlay.type === "node-menu") {
    const path = followNode(overlay.path, events, graph);
    if (path === null) return null;
    return path === overlay.path ? overlay : { ...overlay, path };
  }
  if (overlay.type === "colour-palette" || overlay.type === "shape-palette") return overlay;
  const target = overlay.target;
  if (target.type === "node-name") {
    const path = followNode(target.path, events, graph);
    if (path === null) return null;
    return path === target.path ? overlay : { type: "text-editor", target: { type: "node-name", path } };
  }
  return hasItem(boxes, network, target) ? overlay : null;
}

/** The node's path after `events`, or null when it is no longer in `graph`. */
function followNode(path: Path, events: readonly StoreEvent[], graph: Graph): Path | null {
  const next = renamedPath(path, events);
  return graph.nodes[next] === undefined ? null : next;
}
