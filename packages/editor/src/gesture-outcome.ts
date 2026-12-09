import type { BoxesAndNotes, NetworkItemRef } from "./boxes-notes.js";
import type { EditorState } from "./editor-state.js";
import type { Drag, GestureState } from "./gesture.js";
import type { Layout } from "./layout.js";

/**
 * The gesture state the pure gesture steps read, put together from the editor
 * state (selection, selected box or note) and what the network view still
 * holds itself until the gesture moves into the editor store (the drag and the
 * held key).
 */
export function gestureStateOf(state: EditorState, drag: Drag | null, hold: GestureState["hold"]): GestureState {
  return { selection: state.selection, drag, item: state.selectedItem, hold: hold ?? null };
}

/** What a gesture step hands back for the editor state; parts left out stay as they are. */
export type GestureOutcome = {
  readonly gesture: GestureState;
  readonly layout?: Layout | undefined;
  readonly boxes?: BoxesAndNotes | undefined;
};

/**
 * `state` with the selection, the selected box or note (none when the gesture
 * state names none), and the given layout and boxes of a gesture step.
 * Returns `state` itself when nothing changed, so the step makes no
 * notification.
 */
export function withGestureOutcome(state: EditorState, outcome: GestureOutcome): EditorState {
  const selection = outcome.gesture.selection;
  const item = keptItemRef(state.selectedItem, outcome.gesture.item ?? null);
  const layout = outcome.layout ?? state.layout;
  const boxes = outcome.boxes ?? state.boxes;
  if (selection === state.selection && item === state.selectedItem && layout === state.layout && boxes === state.boxes) {
    return state;
  }
  return { ...state, selection, selectedItem: item, layout, boxes };
}

/** `next`, or `previous` itself when both name the same box or note (or none). */
function keptItemRef(previous: NetworkItemRef | null, next: NetworkItemRef | null): NetworkItemRef | null {
  if (previous === null || next === null) return next;
  return previous.type === next.type && previous.id === next.id ? previous : next;
}
