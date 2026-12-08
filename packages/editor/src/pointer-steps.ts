import type { Graph, NodeTypeRegistry, Path } from "@lovely-nodes/core";
import { nameRect } from "./draw-look.js";
import { contextMenuPress } from "./context-menu.js";
import { dotOnWire } from "./dot-on-wire.js";
import { duplicateDrag } from "./duplicate-drag.js";
import type { EditorState } from "./editor-state.js";
import type { Drag, GestureContext, GestureResult, GestureState, Modifiers } from "./gesture.js";
import { gestureStateOf, withGestureOutcome } from "./gesture-outcome.js";
import { hitTest } from "./hit-test.js";
import { intentStep, type StepResult } from "./intent-steps.js";
import type { PointerIntent, PointerMode, PointerModifiers } from "./intents.js";
import type { HoldAction } from "./keymap.js";
import { subnetUnder } from "./navigation.js";
import { pointerDown, pointerMove, pointerUp } from "./pointer-gestures.js";
import { rectContains, type Point } from "./geometry.js";
import type { Scene, WireDraft } from "./scene.js";
import type { ShakeOptions } from "./shake.js";

/** What a pointer step reads. */
export type PointerStepInput = {
  readonly state: EditorState;
  /** The drag of the running gesture; null when none runs. */
  readonly drag: Drag | null;
  /** The store's graph. */
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  /** The scene of `state` and `drag` (`editorScene`): what is under a point is read from its hit regions. */
  readonly scene: Scene;
  readonly shake: ShakeOptions;
};

/**
 * A pointer step's result: a one-shot step's result (the state in terms of
 * the graph after `transaction`), plus the drag the gesture goes on with; null
 * when no gesture runs after the step (a one-shot click, or a release).
 */
export type PointerStepResult = StepResult & { readonly drag: Drag | null };

/**
 * The pure step of a pointer intent (ADR 0019, "Pointer"), built from the
 * gesture steps the network view ran before (`pointerDown`, `pointerMove`,
 * `pointerUp`, `duplicateDrag`, `dotOnWire`, `contextMenuPress`). The editor
 * store decides from `drag` before and after the step which phase it is: a
 * start, a step, a completion, or one-shot. It never calls a step that the
 * running gesture does not own (a press while one runs).
 */
export function pointerStep(input: PointerStepInput, intent: PointerIntent): PointerStepResult {
  switch (intent.type) {
    case "pointer/down":
      return press(input, intent);
    case "pointer/move": {
      const drag = input.drag;
      if (drag === null) return nothing(input);
      return fromGesture(input, pointerMove(held(input.state, drag), contextOf(input), intent.point, modifiersOf(intent.modifiers), intent.time));
    }
    case "pointer/up": {
      const drag = input.drag;
      if (drag === null) return nothing(input);
      if (drag.kind === "wire" && wireLetGoOfInEmptySpace(input.scene, drag.draft, intent.point)) {
        const { state, graph, types } = input;
        return oneShot(intentStep({ state, graph, types }, { type: "overlay/tab-menu", at: intent.point, from: drag.draft.from }));
      }
      return fromGesture(input, pointerUp(held(input.state, drag), contextOf(input), intent.point, modifiersOf(intent.modifiers)));
    }
    case "pointer/double":
      return double(input, intent.point);
    case "pointer/context":
      return context(input, intent.point);
  }
}

/**
 * A press. With a stroke `mode` the stroke starts wherever it lands. Alt on a
 * node body duplicates the selection (or that node) and drags the copies;
 * Alt on a wire starts an Alt+click dot; anything else is `pointerDown`.
 */
function press(input: PointerStepInput, intent: Extract<PointerIntent, { type: "pointer/down" }>): PointerStepResult {
  const { state, types } = input;
  if (input.drag !== null) return nothing(input);
  const gesture = gestureStateOf(state, null, holdOf(intent.mode));
  const context = contextOf(input);
  const network = state.navigation.network;
  if (intent.mode === undefined && intent.modifiers.alt) {
    const duplicate = duplicateDrag(gesture, context, types, network, intent.point);
    if (duplicate !== null) return fromGesture(input, duplicate);
    if (dotOnWire(context, types, network, intent.point) !== null) {
      return { state, drag: { kind: "dot", point: intent.point }, transaction: null, message: null };
    }
  }
  return fromGesture(input, pointerDown(gesture, context, intent.point, modifiersOf(intent.modifiers)));
}

/**
 * The second press of a double-click: on a box's title bar or a note's body
 * it opens their in-place text editor (unless one is open), on a node's name
 * (`nameRect`) the name editor, on a subnet's body it enters the subnet;
 * elsewhere nothing.
 */
function double(input: PointerStepInput, point: PointerIntent["point"]): PointerStepResult {
  const { state, graph, types, scene } = input;
  if (input.drag !== null) return nothing(input);
  const hit = state.overlay?.type === "text-editor" ? null : hitTest(scene, point);
  if (hit !== null && hit.kind === "item" && (hit.item.type === "note" ? hit.part === "body" : hit.part === "title")) {
    return oneShot(intentStep({ state, graph, types }, { type: "overlay/text-editor", target: hit.item }));
  }
  const named = hit === null && state.overlay?.type !== "text-editor" ? nameUnder(scene, point) : null;
  if (named !== null) {
    return oneShot(intentStep({ state, graph, types }, { type: "overlay/text-editor", target: { type: "node-name", path: named } }));
  }
  const subnet = subnetUnder(graph, scene, point);
  if (subnet === null) return nothing(input);
  return oneShot(intentStep({ state, graph, types }, { type: "network/enter", path: subnet }));
}

/** The node whose name (beside its box, `nameRect`) is at `point`, the topmost drawn; null for none. */
function nameUnder(scene: Scene, point: Point): Path | null {
  for (let index = scene.nodes.length - 1; index >= 0; index--) {
    const node = scene.nodes[index];
    if (node !== undefined && node.shape === "box" && rectContains(nameRect(node), point)) return node.path;
  }
  return null;
}

/**
 * A right-click: on a node, its context menu (`overlay/node-menu`); on empty
 * space the Tab menu at the click, a selected wire dropped first so the menu
 * creates there instead of inserting into the wire; elsewhere nothing.
 */
function context(input: PointerStepInput, point: PointerIntent["point"]): PointerStepResult {
  const { state, graph, types, scene } = input;
  if (input.drag !== null) return nothing(input);
  const pressed = contextMenuPress(scene, state.selection, point);
  switch (pressed.kind) {
    case "none":
      return nothing(input);
    case "node-menu":
      return oneShot(intentStep({ state, graph, types }, { type: "overlay/node-menu", path: pressed.path, at: point }));
    case "tab-menu": {
      const kept = pressed.selection === state.selection ? state : { ...state, selection: pressed.selection, selectedItem: null };
      return oneShot(intentStep({ state: kept, graph, types }, { type: "overlay/tab-menu", at: point }));
    }
  }
}

/**
 * True when a wire dragged out of an output (not one picked up by its input
 * end, whose release there disconnects it) is let go of where it connects to
 * nothing: on empty space, a wire, or a box or note. The release then opens
 * the Tab menu there, and its pick is wired from that output.
 */
export function wireLetGoOfInEmptySpace(scene: Scene, draft: WireDraft, point: Point): boolean {
  if (draft.detach !== null) return false;
  const hit = hitTest(scene, point);
  return hit === null || hit.kind === "wire" || hit.kind === "item";
}

/** The context the pure gesture steps read. */
function contextOf(input: PointerStepInput): GestureContext {
  const { state, graph, scene, types, shake } = input;
  return { graph, scene, layout: state.layout, boxes: state.boxes, types, shake };
}

/** The gesture state of a running drag: a stroke's hold key is held for as long as the stroke runs (the view cancels it when the key comes up). */
function held(state: EditorState, drag: Drag): GestureState {
  const hold: HoldAction | null = drag.kind === "knife" ? "knife" : drag.kind === "wireStroke" ? "wireStroke" : null;
  return gestureStateOf(state, drag, hold);
}

function holdOf(mode: PointerMode | undefined): HoldAction | null {
  if (mode === "knife") return "knife";
  if (mode === "wire-stroke") return "wireStroke";
  return null;
}

function modifiersOf(modifiers: PointerModifiers): Modifiers {
  return { shift: modifiers.shift, command: modifiers.cmd };
}

/** A gesture step's result as a pointer step's: the editor state with its selection, positions and boxes. */
function fromGesture(input: PointerStepInput, result: GestureResult): PointerStepResult {
  const state = withGestureOutcome(input.state, { gesture: result.state, layout: result.layout, boxes: result.boxes });
  return { state, drag: result.state.drag, transaction: result.transaction, message: null };
}

function oneShot(result: StepResult): PointerStepResult {
  return { ...result, drag: null };
}

function nothing(input: PointerStepInput): PointerStepResult {
  return { state: input.state, drag: input.drag, transaction: null, message: null };
}
