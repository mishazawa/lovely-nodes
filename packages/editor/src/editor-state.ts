import type { Graph, OutputRef, Path } from "@lovely-nodes/core";
import { layoutEveryNetwork } from "./auto-layout.js";
import type { BoxesAndNotes, NetworkItemRef } from "./boxes-notes.js";
import { EMPTY_EDITOR_DATA, type EditorData } from "./editor-section.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import type { Appearances } from "./node-appearance.js";
import { nearestNetwork, type Navigation } from "./navigation.js";
import { EMPTY_SELECTION, type Selection } from "./scene.js";

/** What an in-place text editor edits: a node's name, or a box title or a note of the current network. */
export type TextEditorTarget = { readonly type: "node-name"; readonly path: Path } | NetworkItemRef;

/** What is open over the network (ADR 0019): at most one of these. */
export type Overlay =
  | {
      readonly type: "tab-menu";
      readonly at: Point;
      /**
       * The output a dragged wire was let go of from (released on empty space,
       * or Tab pressed while dragging it): the pick wires it into the new node.
       * Absent when the menu was opened otherwise.
       */
      readonly from?: OutputRef;
    }
  | { readonly type: "node-menu"; readonly path: Path; readonly at: Point }
  | { readonly type: "text-editor"; readonly target: TextEditorTarget }
  /** The node colour palette (ADR 0033), opened at `at` (network space); a pick colours the selected nodes. */
  | { readonly type: "colour-palette"; readonly at: Point }
  /** The node shape palette (ADR 0034), opened at `at` (network space); a pick shapes the selected nodes. */
  | { readonly type: "shape-palette"; readonly at: Point };

/**
 * Everything the editor holds about one graph besides the gesture and the
 * history (ADR 0019). `layout`, `boxes`, `appearance` and `navigation` are the editor data
 * saved in a scene file (`editorDataOf`); the rest lives only while the editor
 * runs. The current view is `navigation.views[navigation.network]`; a network
 * with no view yet is framed when it is first shown. Every node of the graph
 * has a position.
 */
export type EditorState = {
  readonly layout: Layout;
  readonly boxes: BoxesAndNotes;
  /** How the user made nodes look (ADR 0033): colours, by path. */
  readonly appearance: Appearances;
  readonly navigation: Navigation;
  readonly selection: Selection;
  /** The selected box or note of the current network. */
  readonly selectedItem: NetworkItemRef | null;
  readonly overlay: Overlay | null;
};

/** The part of `state` saved in a scene file. */
export function editorDataOf(state: EditorState): EditorData {
  return { layout: state.layout, boxes: state.boxes, appearance: state.appearance, navigation: state.navigation };
}

/**
 * The state an editor starts in over `graph`: the given editor data (none by
 * default), its current network moved up to the nearest one that exists,
 * nothing selected or open, and every node without a position auto-laid out.
 */
export function initialEditorState(graph: Graph, data: EditorData = EMPTY_EDITOR_DATA): EditorState {
  return {
    layout: layoutEveryNetwork(graph, data.layout),
    boxes: data.boxes,
    appearance: data.appearance ?? {},
    navigation: { network: nearestNetwork(graph, data.navigation.network), views: data.navigation.views },
    selection: EMPTY_SELECTION,
    selectedItem: null,
    overlay: null,
  };
}
