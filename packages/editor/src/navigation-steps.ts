import type { EditorState } from "./editor-state.js";
import type { Point, Rect } from "./geometry.js";
import type { NetworkMove } from "./navigation.js";
import { frameView, initialView, panView, zoomView, type View, type ViewportSize } from "./view.js";

/**
 * The view of the current network: `navigation.views[navigation.network]`, or
 * the unframed start view when that network has none yet.
 */
export function currentView(state: EditorState): View {
  const network = state.navigation.network;
  const transform = state.navigation.views[network];
  return transform === undefined ? initialView(network) : { network, ...transform };
}

/** Whether the current network has a view yet; one without is framed when it is first shown. */
export function hasCurrentView(state: EditorState): boolean {
  return state.navigation.views[state.navigation.network] !== undefined;
}

/** `state` with `view` stored as its network's view; `state` itself when it is already stored. */
export function withView(state: EditorState, view: View): EditorState {
  const stored = state.navigation.views[view.network];
  if (stored !== undefined && stored.x === view.x && stored.y === view.y && stored.scale === view.scale) return state;
  const views = { ...state.navigation.views, [view.network]: { x: view.x, y: view.y, scale: view.scale } };
  return { ...state, navigation: { ...state.navigation, views } };
}

/** Pans the current network's view by `dx`, `dy` screen pixels. */
export function panStep(state: EditorState, dx: number, dy: number): EditorState {
  return withView(state, panView(currentView(state), dx, dy));
}

/** Zooms the current network's view by `factor`, keeping the network point under `at` (screen pixels) in place. */
export function zoomStep(state: EditorState, at: Point, factor: number): EditorState {
  return withView(state, zoomView(currentView(state), at, factor));
}

/** Fits `bounds` (the current network's content, network space) into a viewport of `size` screen pixels. */
export function frameStep(state: EditorState, bounds: Rect | null, size: ViewportSize): EditorState {
  return withView(state, frameView(currentView(state), bounds, size));
}

/**
 * Makes `move.network` current with the selection the move says; the selected
 * box or note is dropped. Each network keeps its own view, so nothing is
 * remembered on the way out. `state` itself when there is no move.
 */
export function moveStep(state: EditorState, move: NetworkMove | null): EditorState {
  if (move === null) return state;
  return {
    ...state,
    navigation: { network: move.network, views: state.navigation.views },
    selection: move.selection,
    selectedItem: null,
  };
}
