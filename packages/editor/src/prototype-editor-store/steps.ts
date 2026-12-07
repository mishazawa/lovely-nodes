/*
 * PROTOTYPE — throwaway, never merges into develop (mishazawa/lovely-nodes#158).
 * Steps in the draft signature, wrapping today's pure gesture functions.
 */
import { validate, type Path } from "@lovely-nodes/core";
import { collapseSelection } from "../collapse-selection.js";
import { duplicateDrag } from "../duplicate-drag.js";
import type { Point } from "../geometry.js";
import { NO_MODIFIERS, type GestureContext, type GestureResult, type GestureState, type Modifiers } from "../gesture.js";
import { pointerDown, pointerMove, pointerUp } from "../pointer-gestures.js";
import { scene } from "../scene.js";
import { graphWhileDragging } from "../shake-loose.js";
import { DEFAULT_SHAKE } from "../shake.js";
import { snapshot, undoOfSent, type EditorState, type Step, type StepInput, type StepResult } from "./editor-state.js";

/** The scene is derived: built from the state, the gesture and the graph, never stored. */
function contextOf(input: StepInput): GestureContext {
  const { state, gesture, graph, types } = input;
  const shown = graphWhileDragging(gestureStateOf(input), graph);
  const drag = gesture?.drag ?? null;
  const drawn = scene({
    graph: shown,
    types,
    layout: state.layout,
    view: state.navigation,
    selection: state.selection,
    problems: validate(shown, types),
    insertTarget: drag?.kind === "nodes" ? drag.insert : null,
    boxes: state.boxes,
    selectedItem: state.selectedItem,
  });
  return { graph, scene: drawn, layout: state.layout, boxes: state.boxes, types, shake: DEFAULT_SHAKE };
}

function gestureStateOf(input: StepInput): GestureState {
  return { selection: input.state.selection, drag: input.gesture?.drag ?? null, item: input.state.selectedItem };
}

function stateOf(input: StepInput, result: GestureResult): EditorState {
  return {
    ...input.state,
    layout: result.layout,
    boxes: result.boxes ?? input.state.boxes,
    selection: result.state.selection,
    selectedItem: result.state.item ?? null,
  };
}

function nothing(input: StepInput): StepResult {
  return { state: input.state, gesture: input.gesture, transaction: null, message: null };
}

/** Primary press. Starts a gesture when today's step starts a drag; otherwise a one-shot (e.g. a flag toggle). */
export function press(point: Point, modifiers: Modifiers = NO_MODIFIERS): Step {
  return (input) => {
    if (input.gesture !== null) return nothing(input);
    const result = pointerDown(gestureStateOf(input), contextOf(input), point, modifiers);
    const state = stateOf(input, result);
    const drag = result.state.drag;
    const gesture = drag === null ? null : { before: snapshot(input.state), sent: [], drag };
    return { state, gesture, transaction: result.transaction, message: null };
  };
}

/** Alt+press: the copies are sent at once, the gesture stays in progress. */
export function altPress(point: Point): Step {
  return (input) => {
    if (input.gesture !== null) return nothing(input);
    const result = duplicateDrag(gestureStateOf(input), contextOf(input), input.types, input.state.navigation.network, point);
    if (result === null) return press(point)(input);
    const drag = result.state.drag;
    if (drag === null) return nothing(input);
    return {
      state: stateOf(input, result),
      gesture: { before: snapshot(input.state), sent: [], drag },
      transaction: result.transaction,
      message: null,
    };
  };
}

export function move(point: Point, time?: number, modifiers: Modifiers = NO_MODIFIERS): Step {
  return (input) => {
    const gesture = input.gesture;
    if (gesture === null) return nothing(input);
    const result = pointerMove(gestureStateOf(input), contextOf(input), point, modifiers, time);
    const drag = result.state.drag ?? gesture.drag;
    return { state: stateOf(input, result), gesture: { ...gesture, drag }, transaction: result.transaction, message: null };
  };
}

/** Release: the gesture is complete; its transaction (a shake's disconnects and the drop) goes out with it. */
export function release(point: Point, modifiers: Modifiers = NO_MODIFIERS): Step {
  return (input) => {
    if (input.gesture === null) return nothing(input);
    const result = pointerUp(gestureStateOf(input), contextOf(input), point, modifiers);
    return { state: stateOf(input, result), gesture: null, transaction: result.transaction, message: null };
  };
}

/** Esc / pointercancel: back to `before`, what was sent taken back, no entry. Nothing to do without a gesture. */
export function cancel(): Step {
  return (input) => {
    const gesture = input.gesture;
    if (gesture === null) return nothing(input);
    return {
      state: { ...input.state, ...gesture.before },
      gesture: null,
      transaction: undoOfSent(gesture.sent),
      message: null,
      restore: true,
    };
  };
}

/**
 * Collapse the selection into a subnet: the ordering check. The step's
 * positions for the new nodes are in after-terms; the children's positions
 * are still under their old paths and reach the new ones by follow.
 */
export function collapse(): Step {
  return (input) => {
    if (input.gesture !== null) return { ...nothing(input), message: { text: "Finish the drag first", isProblem: true } };
    const edit = collapseSelection({ graph: input.graph, types: input.types, selection: input.state.selection, layout: input.state.layout });
    if (!edit.ok) return { ...nothing(input), message: { text: "Cannot collapse", isProblem: true } };
    const layout = { ...input.state.layout, ...edit.layout.after };
    return { state: { ...input.state, layout, selection: edit.selection }, gesture: null, transaction: edit.commands, message: null };
  };
}

/** A one-shot graph edit with no editor change, e.g. from a menu. */
export function toggleBypass(path: Path): Step {
  return (input) => {
    const on = input.graph.nodes[path]?.flags.bypass === true;
    return { ...nothing(input), transaction: [{ type: "flag/set", path, flag: "bypass", value: !on }] };
  };
}
