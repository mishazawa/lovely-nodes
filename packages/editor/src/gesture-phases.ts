import type { Command, Path } from "@lovely-nodes/core";
import type { BoxesAndNotes, NetworkItemRef } from "./boxes-notes.js";
import { diffEditorStates } from "./editor-diff.js";
import type { EditorState } from "./editor-state.js";
import type { Drag } from "./gesture.js";
import { entryOfStep } from "./history-entry.js";
import type { HistoryEntry } from "./history.js";
import type { Layout } from "./layout.js";
import type { Selection } from "./scene.js";

/**
 * What a gesture goes back to (ADR 0019, "The gesture"): positions, boxes and
 * notes, and the selection, taken at the press before the press acts. It is
 * in the paths of the graph before the gesture and never follows core's
 * events: a cancel first takes the graph back to those paths.
 */
export type GestureBefore = {
  readonly layout: Layout;
  readonly boxes: BoxesAndNotes;
  readonly selection: Selection;
  readonly selectedItem: NetworkItemRef | null;
};

/**
 * A Parameter panel slider, ladder or ramp key drag (ADR 0019, "Parameter
 * panel"; ADR 0042): every step sets the parms, live; the release makes one entry.
 */
export type ParmDrag = {
  readonly kind: "parm";
  /** The node whose parms are dragged. */
  readonly path: Path;
  /** One for a slider or ladder; a ramp key's position and value together. */
  readonly parms: readonly string[];
};

/** What a gesture drags: the pointer in the network view (`Drag`), or a parm in the Parameter panel. */
export type GestureDrag = Drag | ParmDrag;

/**
 * The gesture the editor store runs, beside its state; at most one per
 * editor, the Parameter panel's slider and ladder included. `null` in its
 * place means nothing is under way and every change is committed.
 */
export type Gesture = {
  readonly before: GestureBefore;
  /**
   * The inverses of the transactions the gesture has sent to the graph so far,
   * in the order sent (the copies of an Alt+drag duplicate, a slider's
   * `parm/set`s). Undoing them, last first, takes the graph back to where the
   * gesture began.
   */
  readonly sent: readonly (readonly Command[])[];
  /** What is dragged: the pointer in the network (the pure gesture steps read and replace it) or a parm. */
  readonly drag: GestureDrag;
};

/** The network view's drag of `gesture`; null for none and for a parm drag, which the network does not draw. */
export function pointerDragOf(gesture: Gesture | null): Drag | null {
  if (gesture === null || gesture.drag.kind === "parm") return null;
  return gesture.drag;
}

/** The snapshot a gesture starting from `state` goes back to. */
export function gestureBefore(state: EditorState): GestureBefore {
  return { layout: state.layout, boxes: state.boxes, selection: state.selection, selectedItem: state.selectedItem };
}

/** A gesture starting from `state` with `drag`; `inverse` is that of a transaction the press sent (a duplicate's copies). */
export function startGesture(state: EditorState, drag: GestureDrag, inverse: readonly Command[] | null): Gesture {
  return { before: gestureBefore(state), sent: inverse === null ? [] : [inverse], drag };
}

/** `gesture` with the drag of its next step and, when the step sent a transaction, its inverse. */
export function steppedGesture(gesture: Gesture, drag: GestureDrag, inverse: readonly Command[] | null): Gesture {
  return { ...gesture, drag, sent: inverse === null ? gesture.sent : [...gesture.sent, inverse] };
}

/** The commands that take back everything `sent` did, last first; null when nothing was sent. */
export function undoOfSent(sent: readonly (readonly Command[])[]): readonly Command[] | null {
  const commands: Command[] = [];
  for (let index = sent.length - 1; index >= 0; index--) commands.push(...(sent[index] ?? []));
  return commands.length === 0 ? null : commands;
}

/**
 * The graph part of a completed gesture's entry: the release's own inverse
 * (null when the release sent nothing) first, then the undo of what the
 * gesture sent before it.
 */
export function completionUndo(release: readonly Command[] | null, sent: readonly (readonly Command[])[]): readonly Command[] | null {
  const earlier = undoOfSent(sent);
  if (release === null) return earlier;
  if (earlier === null) return release;
  return [...release, ...earlier];
}

/**
 * The one history entry of a completed gesture: `graph` (what undo
 * dispatches) and the positions, boxes, notes and memberships that differ
 * between `before` and the state `after` the gesture, by what they touched.
 * Null when the gesture changed none of them (a click, a selection box).
 */
export function gestureEntry(before: GestureBefore, after: EditorState, graph: readonly Command[] | null): HistoryEntry | null {
  const start: EditorState = { ...after, ...before };
  return entryOfStep(start, after, diffEditorStates(start, after), graph);
}

/**
 * The state after a cancel: `state` (already followed through the undo of
 * what the gesture sent, so in the paths of the graph before the gesture)
 * with `before` put back. The navigation (a pan or zoom during the gesture)
 * and the overlay stay as they are.
 */
export function cancelledState(state: EditorState, before: GestureBefore): EditorState {
  return { ...state, ...before };
}
