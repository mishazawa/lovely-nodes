import type { Command, FlagName, Graph, InputRef, OutputRef, Path } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { GestureContext, GestureResult, GestureState } from "./gesture.js";
import { hitTest } from "./hit-test.js";
import { setPosition } from "./layout.js";
import { EMPTY_SELECTION, type HitRegion, type Scene, type SceneNode, type WireDraft } from "./scene.js";
import { selectNode, selectWire } from "./selection.js";

/**
 * Primary-button press at `point` (network space). Pure: decides from the
 * scene's hit regions what the press grabs.
 * - empty space: clears the selection;
 * - a flag box: toggles bypass, or moves display here (one transaction);
 * - an output dot: starts a wire;
 * - a wired input dot (a multi-input's wire ends included): picks that wire up
 *   by its input end;
 * - a wire: selects it;
 * - a node body or a multi-input bar between its wire ends: selects the node
 *   and starts moving it.
 */
export function pointerDown(state: GestureState, context: GestureContext, point: Point): GestureResult {
  const hit = hitTest(context.scene, point);
  const idle: GestureState = { ...state, drag: null };
  if (hit === null) return unchanged({ selection: EMPTY_SELECTION, drag: null }, context);

  switch (hit.kind) {
    case "flag":
      return { state: idle, layout: context.layout, transaction: flagToggle(context.graph, hit.path, hit.flag) };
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
    case "multi-input": {
      const position = context.layout[hit.path] ?? { x: hit.rect.x, y: hit.rect.y };
      const offset = { x: point.x - position.x, y: point.y - position.y };
      return unchanged({ selection: selectNode(hit.path), drag: { kind: "node", path: hit.path, offset } }, context);
    }
  }
}

/** Pointer moved to `point` while the button is held: moves the node or the wire's loose end. */
export function pointerMove(state: GestureState, context: GestureContext, point: Point): GestureResult {
  const drag = state.drag;
  if (drag === null) return unchanged(state, context);
  if (drag.kind === "node") {
    const position = { x: point.x - drag.offset.x, y: point.y - drag.offset.y };
    return { state, layout: setPosition(context.layout, drag.path, position), transaction: null };
  }
  return unchanged({ ...state, drag: { kind: "wire", draft: { ...drag.draft, pointer: point } } }, context);
}

/**
 * Button released at `point`. A node move ends with no transaction (positions
 * are editor data; the view records the move in the editor history). A wire
 * ends as one transaction: the picked-up wire is disconnected and/or the new
 * one connected.
 */
export function pointerUp(state: GestureState, context: GestureContext, point: Point): GestureResult {
  const drag = state.drag;
  const released: GestureState = { ...state, drag: null };
  if (drag === null || drag.kind === "node") return unchanged(released, context);
  const hit = hitTest(context.scene, point);
  return { state: released, layout: context.layout, transaction: wireDrop(context.graph, context.scene, drag.draft, hit) };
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
  if (hit === null || hit.kind === "wire") return null;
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

function flagToggle(graph: Graph, path: Path, flag: FlagName): readonly Command[] | null {
  const node = graph.nodes[path];
  if (node === undefined) return null;
  const on = node.flags[flag] === true;
  // Display cannot be cleared, only moved; clicking the holder changes nothing.
  if (flag === "display") return on ? null : [{ type: "flag/set", path, flag, value: true }];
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
