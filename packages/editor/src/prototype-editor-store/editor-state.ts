/*
 * PROTOTYPE — throwaway, never merges into develop.
 * Wayfinder ticket "Prototype the entry-building pipeline on the hard cases"
 * (mishazawa/lovely-nodes#158). A draft EditorState, the gesture beside it,
 * and the step signature the editor store runs.
 */
import type { Command, Graph, NodeTypeRegistry, StoreEvent } from "@lovely-nodes/core";
import type { BoxesAndNotes, NetworkItemRef } from "../boxes-notes.js";
import { followBoxesAndNotesEvents } from "../boxes-notes-follow.js";
import type { Drag } from "../gesture.js";
import { followLayoutEvents, type Layout } from "../layout.js";
import type { Selection } from "../scene.js";
import { followSelection } from "../selection.js";
import type { View } from "../view.js";

/** Draft of "What EditorState holds" (overlay and per-network views left out). */
export type EditorState = {
  readonly layout: Layout;
  readonly boxes: BoxesAndNotes;
  /** One field, always fresh; the prototype keeps only the current network's view. */
  readonly navigation: View;
  readonly selection: Selection;
  readonly selectedItem: NetworkItemRef | null;
};

/** What a cancel puts back and what the history entry's `before` is: in terms of the graph before the gesture. */
export type Before = Pick<EditorState, "layout" | "boxes" | "selection" | "selectedItem">;

/** The gesture in progress, beside the state (ticket "Where the gesture in progress lives"). */
export type Gesture = {
  readonly before: Before;
  /** Inverses of the transactions the gesture has sent so far, oldest first. The store fills this, not the step. */
  readonly sent: readonly (readonly Command[])[];
  /** Today's drag, reused as is: what the pointer is doing. */
  readonly drag: Drag;
};

export type Message = { readonly text: string; readonly isProblem: boolean };

export type StepInput = {
  readonly state: EditorState;
  readonly gesture: Gesture | null;
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
};

/**
 * What one step returns. The store dispatches `transaction`, follows `state`
 * through the events it produced, and decides the history from the gesture
 * before and after:
 * - gesture after the step  → in progress: the inverse joins `gesture.sent`, no entry;
 * - gesture before, none after → complete: one entry, `before` → the new state;
 * - no gesture either side   → a one-shot edit: one entry;
 * - `restore`                 → a cancel: `state` is a snapshot, put back as is (not followed), no entry.
 */
export type StepResult = {
  readonly state: EditorState;
  readonly gesture: Gesture | null;
  readonly transaction: readonly Command[] | null;
  readonly message: Message | null;
  readonly restore?: boolean;
};

/** Raw input (point, modifiers, time) is closed over by the step factory, so the store runs every step the same way. */
export type Step = (input: StepInput) => StepResult;

export function snapshot(state: EditorState): Before {
  return { layout: state.layout, boxes: state.boxes, selection: state.selection, selectedItem: state.selectedItem };
}

/**
 * The one follow function over the whole state: renames re-key positions,
 * memberships and the selection; deletes drop memberships and selected nodes.
 * Returns `state` itself when nothing changed.
 */
export function followState(state: EditorState, events: readonly StoreEvent[], graph: Graph, types: NodeTypeRegistry): EditorState {
  if (events.length === 0) return state;
  const layout = followLayoutEvents(state.layout, events);
  const boxes = followBoxesAndNotesEvents(state.boxes, events);
  const selection = followSelection(state.selection, events, graph, types);
  if (layout === state.layout && boxes === state.boxes && selection === state.selection) return state;
  return { ...state, layout, boxes, selection };
}

/** The inverses of `sent`, newest first, as one transaction: takes the graph back to before the gesture. */
export function undoOfSent(sent: readonly (readonly Command[])[]): readonly Command[] | null {
  const commands: Command[] = [];
  for (let index = sent.length - 1; index >= 0; index--) commands.push(...(sent[index] ?? []));
  return commands.length === 0 ? null : commands;
}
