import type { Command, FlagName, Graph, InputRef, OutputRef, Path } from "@lovely-nodes/core";
import { boxRect, boxSelection, nodesTouching } from "./box-select.js";
import { dropNodes } from "./box-note-edits.js";
import { dragItem, pressItem, releaseItem } from "./box-note-gestures.js";
import { dotOnWire } from "./dot-on-wire.js";
import { canDropOntoWire, dropOntoWireCommands, dropOntoWireTarget } from "./drop-onto-wire.js";
import type { Point } from "./geometry.js";
import { NO_MODIFIERS, selectMode, type Drag, type GestureContext, type GestureResult, type GestureState, type Modifiers } from "./gesture.js";
import { hitTest } from "./hit-test.js";
import { moveTemplateCommands } from "./flag-selection.js";
import { extendKnife, finishKnife, startKnife } from "./knife.js";
import type { Layout } from "./layout.js";
import type { HitRegion, InsertTarget, Scene, SceneNode, Selection, WireDraft } from "./scene.js";
import { addNodes, isSelected, removeNodes, selectNode, selectWire } from "./selection.js";
import { shakeLoose } from "./shake-loose.js";
import { DEFAULT_SHAKE, startShake, trackShake } from "./shake.js";
import { toScreen } from "./view.js";
import { extendWireStroke, finishWireStroke, startWireStroke } from "./wire-stroke.js";

type NodeDrag = Extract<Drag, { kind: "nodes" }>;

/**
 * Primary-button press at `point` (network space). Pure: decides from the
 * scene's hit regions what the press grabs.
 * - with the knife key held: starts the knife wherever the press lands (see `knife.ts`);
 * - with the wire-stroke key held: starts the wire stroke likewise (see `wire-stroke.ts`);
 * - empty space: starts a selection box (a click with no drag clears the
 *   selection; with Shift or Cmd it keeps it);
 * - a flag box: toggles bypass, or moves display here (one transaction);
 * - an output dot: starts a wire;
 * - a wired input dot (a multi-input's wire ends included): picks that wire up
 *   by its input end;
 * - a wire: selects it alone;
 * - a node body or a multi-input bar between its wire ends: see `pressNode`;
 * - a network box or sticky note: see `pressItem`.
 */
export function pointerDown(
  state: GestureState,
  context: GestureContext,
  point: Point,
  modifiers: Modifiers = NO_MODIFIERS,
): GestureResult {
  if (state.hold === "knife") return startKnife(state, context, point);
  if (state.hold === "wireStroke") return startWireStroke(state, context, point);
  const hit = hitTest(context.scene, point);
  const idle: GestureState = { ...state, drag: null };
  if (hit === null) {
    const mode = selectMode(modifiers);
    const drag: Drag = { kind: "box", origin: point, pointer: point, mode, base: state.selection };
    return unchanged({ selection: boxSelection(state.selection, [], mode), drag }, context);
  }

  switch (hit.kind) {
    case "flag":
      return { state: idle, layout: context.layout, transaction: flagToggle(context.graph, hit.path, hit.flag, modifiers.shift) };
    case "output":
      return startWire(idle, context, { node: hit.path, output: hit.output }, null, point);
    case "input": {
      const wire = wireInto(context.graph, { node: hit.path, input: hit.input });
      if (wire === undefined) return unchanged(idle, context);
      return startWire(idle, context, wire.from, wire.to, point);
    }
    case "wire":
      return unchanged({ selection: selectWire(hit.to), drag: null }, context);
    case "node":
    case "multi-input":
      return pressNode(state, context, hit.path, point, modifiers);
    case "item":
      return pressItem(state, context, hit, point);
  }
}

/**
 * A press on a node:
 * - plain, on an unselected node: selects only it and starts moving it;
 * - plain, on a selected node: makes it current and starts moving the whole
 *   set; released without a move, it selects only that node;
 * - Shift: adds it (as current) and starts moving the set;
 * - Cmd: takes it out of the selection, nothing moves.
 */
function pressNode(state: GestureState, context: GestureContext, path: Path, point: Point, modifiers: Modifiers): GestureResult {
  const mode = selectMode(modifiers);
  if (mode === "remove") return unchanged({ selection: removeNodes(state.selection, [path]), drag: null }, context);

  let selection: Selection;
  let clickSelects: Path | null = null;
  if (mode === "add" || isSelected(state.selection, path)) {
    selection = addNodes(state.selection, [path], path);
    if (mode === "replace" && selection.nodes.length > 1) clickSelects = path;
  } else {
    selection = selectNode(path);
  }
  const drag: Drag = {
    kind: "nodes",
    paths: selection.nodes,
    origin: point,
    start: positionsOf(context.layout, selection.nodes),
    clickSelects,
    moved: false,
    insertable: canDropOntoWire(context.graph, context.types, selection.nodes),
    insert: null,
    shake: startShake(toScreen(context.scene.view, point)),
    loose: null,
  };
  return unchanged({ selection, drag }, context);
}

/**
 * Pointer moved to `point` while the button is held: moves the grabbed nodes
 * together, the wire's loose end, or the selection box (whose nodes are
 * selected as it goes). A single node with no wire out dragged over a wire marks it as
 * the insert target, unless Shift is held. With the event's `time` (ms), a
 * node drag also watches for a shake (`trackShake`): once shaken, the nodes
 * come loose from their chain in the drag's graph (`loose`), which the view
 * draws, and a single node left unwired may then be dropped onto a wire.
 */
export function pointerMove(
  state: GestureState,
  context: GestureContext,
  point: Point,
  modifiers: Modifiers = NO_MODIFIERS,
  time?: number,
): GestureResult {
  const drag = state.drag;
  if (drag === null) return unchanged(state, context);
  switch (drag.kind) {
    case "nodes": {
      const dx = point.x - drag.origin.x;
      const dy = point.y - drag.origin.y;
      const layout: Record<Path, Point> = { ...context.layout };
      for (const path of Object.keys(drag.start)) {
        const position = drag.start[path];
        if (position !== undefined) layout[path] = { x: position.x + dx, y: position.y + dy };
      }
      const moved = drag.moved || dx !== 0 || dy !== 0;
      const shaken = time === undefined ? drag : shakeStep(drag, context, point, time);
      const insert = insertTargetOf(shaken, context, point, modifiers);
      return { state: { ...state, drag: { ...shaken, moved, insert } }, layout, transaction: null };
    }
    case "wire":
      return unchanged({ ...state, drag: { kind: "wire", draft: { ...drag.draft, pointer: point } } }, context);
    case "box": {
      const touched = nodesTouching(context.scene, boxRect(drag.origin, point));
      return unchanged({ selection: boxSelection(drag.base, touched, drag.mode), drag: { ...drag, pointer: point } }, context);
    }
    case "item":
      return dragItem(state, context, drag, point);
    case "knife":
      return extendKnife(state, context, drag, point);
    case "wireStroke":
      return extendWireStroke(state, context, drag, point);
    case "dot":
      return unchanged(state, context);
  }
}

/**
 * Button released at `point`. A node move ends with no transaction (positions
 * are editor data; the view records the move in the editor history as one
 * entry): moved nodes dropped inside a network box join it, dragged out of
 * theirs they leave it. A click with no move on a node of a larger selection
 * selects only that node. A single node with no wire out released over a wire (Shift
 * not held) is inserted into it: the two connects are the transaction, which
 * the view records with the move as one entry. A drag that was shaken loose
 * puts its disconnects and heal first in that transaction. A box or note drag ends as
 * `releaseItem` says. A box ends with the selection it shows. A wire ends as one
 * transaction: the picked-up wire is disconnected and/or the new one connected.
 * The knife ends as `finishKnife` says, the wire stroke as `finishWireStroke`.
 * An Alt+click dot ends as `dotOnWire` plans it at the press point, the dot
 * selected; nothing when the wire is gone from under it or the context has no
 * node types.
 */
export function pointerUp(state: GestureState, context: GestureContext, point: Point, modifiers: Modifiers = NO_MODIFIERS): GestureResult {
  const drag = state.drag;
  const released: GestureState = { ...state, drag: null };
  if (drag === null || drag.kind === "box") return unchanged(released, context);
  if (drag.kind === "item") return releaseItem(released, context, drag);
  if (drag.kind === "knife") return finishKnife(state, context, drag, point);
  if (drag.kind === "wireStroke") return finishWireStroke(state, context, drag, point);
  if (drag.kind === "dot") return releaseDot(released, context, drag.point);
  if (drag.kind === "nodes") {
    if (!drag.moved && drag.clickSelects !== null) return unchanged({ selection: selectNode(drag.clickSelects), drag: null }, context);
    if (!drag.moved) return unchanged(released, context);
    const path = drag.paths[0];
    const drop = drag.insertable && path !== undefined ? dropOntoWireCommands(afterShake(drag, context), path, point, modifiers) : null;
    const commands = [...(drag.loose?.commands ?? []), ...(drop ?? [])];
    const transaction = commands.length === 0 ? null : commands;
    const result = { state: released, layout: context.layout, transaction };
    if (context.boxes === undefined) return result;
    const boxes = dropNodes(context.boxes, context.scene.view.network, drag.paths, context.layout);
    return { ...result, boxes };
  }
  const hit = hitTest(context.scene, point);
  return { state: released, layout: context.layout, transaction: wireDrop(context.graph, context.scene, drag.draft, hit) };
}

/** The release of an Alt+click dot: the dot inserted into the wire at `point`, and selected. */
function releaseDot(released: GestureState, context: GestureContext, point: Point): GestureResult {
  const types = context.types;
  const dot = types === undefined ? null : dotOnWire(context, types, context.scene.view.network, point);
  if (dot === null) return unchanged(released, context);
  return { state: { ...released, selection: dot.selection, item: null }, layout: dot.layout, transaction: dot.transaction };
}

/** The wire a node drag would drop into at `point`; null unless the drag is insertable. */
function insertTargetOf(drag: NodeDrag, context: GestureContext, point: Point, modifiers: Modifiers): InsertTarget | null {
  const path = drag.paths[0];
  if (!drag.insertable || path === undefined) return null;
  return dropOntoWireTarget(afterShake(drag, context), path, point, modifiers);
}

/**
 * Feeds the pointer sample to the shake detector. On a shake the dragged
 * nodes come loose (`shakeLoose`), and a single node that is then unwired
 * becomes insertable. A drag already loose, one without a detector (a
 * duplicate), and a set with no wires to the outside are left as they are.
 */
function shakeStep(drag: NodeDrag, context: GestureContext, point: Point, time: number): NodeDrag {
  const types = context.types;
  if (drag.shake === undefined || (drag.loose ?? null) !== null || types === undefined) return drag;
  const screen = toScreen(context.scene.view, point);
  const step = trackShake(drag.shake, { x: screen.x, y: screen.y, time }, context.shake ?? DEFAULT_SHAKE);
  if (!step.shaken) return { ...drag, shake: step.tracker };
  const loose = shakeLoose(context.graph, types, drag.paths);
  if (loose === null) return { ...drag, shake: step.tracker };
  return { ...drag, shake: step.tracker, loose, insertable: canDropOntoWire(loose.graph, types, drag.paths) };
}

/** The context with the graph as the shake left it, which the scene already shows. */
function afterShake(drag: NodeDrag, context: GestureContext): GestureContext {
  const loose = drag.loose ?? null;
  return loose === null ? context : { ...context, graph: loose.graph };
}

/** The positions of `paths` that have one. */
function positionsOf(layout: Layout, paths: readonly Path[]): Layout {
  const positions: Record<Path, Point> = {};
  for (const path of paths) {
    const position = layout[path];
    if (position !== undefined) positions[path] = position;
  }
  return positions;
}

/** The commands that finish a wire drag dropped on `hit`, or null when nothing changes. */
export function wireDrop(graph: Graph, scene: Scene, draft: WireDraft, hit: HitRegion | null): readonly Command[] | null {
  const target = dropTarget(graph, scene, draft, hit);
  const { detach } = draft;
  if (target !== null && detach !== null && sameInput(target.under ?? target.to, detach)) return null;

  const commands: Command[] = [];
  if (detach !== null) commands.push({ type: "wire/disconnect", to: detach });
  if (target !== null && (target.under === null || !alreadyWired(graph, draft.from, target.under))) {
    commands.push({ type: "wire/connect", from: draft.from, to: target.to });
  }
  return commands.length === 0 ? null : commands;
}

/** Where a dropped wire goes. */
type DropTarget = {
  /** The input to connect, numbered as it is once the picked-up wire is disconnected. */
  readonly to: InputRef;
  /** The input under the drop, numbered as it is now; null when the wire is appended to a multi-input. */
  readonly under: InputRef | null;
};

/**
 * Which input a dropped wire goes into: the input dot under the pointer (on a
 * multi-input, replacing that wire); the end of a multi-input when dropped on
 * its bar; or, over another part of a node, its first empty fixed input, else
 * the end of its multi-input, else input 0. Never the node the wire starts from.
 */
function dropTarget(graph: Graph, scene: Scene, draft: WireDraft, hit: HitRegion | null): DropTarget | null {
  if (hit === null || hit.kind === "wire" || hit.kind === "item") return null;
  if (hit.path === draft.from.node) return null;
  const node = scene.nodes.find((candidate) => candidate.path === hit.path);
  if (hit.kind === "input") {
    const under = { node: hit.path, input: hit.input };
    return { to: afterDetach(node, under, draft.detach), under };
  }
  if (node === undefined) return null;
  if (hit.kind === "multi-input") return appendTarget(node, draft.detach);

  const fixed = node.multiInput === null ? node.inputs.length : node.multiInput.first;
  for (let index = 0; index < fixed; index++) {
    const into = { node: hit.path, input: index };
    const taken = wireInto(graph, into) !== undefined && !(draft.detach !== null && sameInput(draft.detach, into));
    if (!taken) return { to: into, under: into };
  }
  if (node.multiInput !== null) return appendTarget(node, draft.detach);
  if (fixed === 0) return null;
  const first = { node: hit.path, input: 0 };
  return { to: first, under: first };
}

/** The end of `node`'s multi-input, one lower when the picked-up wire leaves that same list. */
function appendTarget(node: SceneNode, detach: InputRef | null): DropTarget | null {
  const multi = node.multiInput;
  if (multi === null) return null;
  let end = multi.first + multi.count;
  if (detach !== null && detach.node === node.path && detach.input >= multi.first) end--;
  return { to: { node: node.path, input: end }, under: null };
}

/**
 * `under` renumbered for after the picked-up wire is disconnected: a multi-input
 * compacts, so a later wire end of the same list moves down by one.
 */
function afterDetach(node: SceneNode | undefined, under: InputRef, detach: InputRef | null): InputRef {
  const multi = node?.multiInput ?? null;
  if (multi === null || detach === null || detach.node !== under.node) return under;
  if (detach.input < multi.first || under.input <= detach.input) return under;
  return { node: under.node, input: under.input - 1 };
}

/**
 * A click on a flag strip. Display cannot be cleared, only moved: clicking the
 * holder changes nothing. Template moves like display (`moveTemplateCommands`)
 * unless Shift is held, which toggles it on this node alone. Others toggle.
 */
function flagToggle(graph: Graph, path: Path, flag: FlagName, shift: boolean): readonly Command[] | null {
  const node = graph.nodes[path];
  if (node === undefined) return null;
  const on = node.flags[flag] === true;
  if (flag === "display") return on ? null : [{ type: "flag/set", path, flag, value: true }];
  if (flag === "template" && !shift) return moveTemplateCommands(graph, path);
  return [{ type: "flag/set", path, flag, value: !on }];
}

function startWire(
  state: GestureState,
  context: GestureContext,
  from: OutputRef,
  detach: InputRef | null,
  pointer: Point,
): GestureResult {
  return unchanged({ ...state, drag: { kind: "wire", draft: { from, detach, pointer } } }, context);
}

function unchanged(state: GestureState, context: GestureContext): GestureResult {
  return { state, layout: context.layout, transaction: null };
}

function wireInto(graph: Graph, to: InputRef): { from: OutputRef; to: InputRef } | undefined {
  return graph.wires.find((wire) => sameInput(wire.to, to));
}

function alreadyWired(graph: Graph, from: OutputRef, to: InputRef): boolean {
  const wire = wireInto(graph, to);
  return wire !== undefined && wire.from.node === from.node && wire.from.output === from.output;
}

function sameInput(a: InputRef, b: InputRef): boolean {
  return a.node === b.node && a.input === b.input;
}
