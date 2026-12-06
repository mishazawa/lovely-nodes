import type { Command, InputRef } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { Drag, GestureContext, GestureResult, GestureState } from "./gesture.js";
import { EMPTY_SELECTION } from "./scene.js";
import { segmentCrossesCurve } from "./stroke-crossing.js";

/**
 * Cut wires with a stroke (ARCHITECTURE "Editor gestures" → "Cut wires with a
 * stroke"). Pure. While the `knife` hold key is down a press anywhere starts
 * a free-hand stroke; every wire it crosses is marked (the scene draws it
 * dashed) and releasing disconnects exactly those, as one transaction. Esc
 * (`cancelDrag`) or letting go of the key before the button cuts nothing.
 */

type KnifeDrag = Extract<Drag, { kind: "knife" }>;

/** A press with the knife key held: the stroke starts at `point`, nothing crossed yet. */
export function startKnife(state: GestureState, context: GestureContext, point: Point): GestureResult {
  const drag: KnifeDrag = { kind: "knife", stroke: [point], cut: [] };
  return { state: { ...state, drag }, layout: context.layout, transaction: null };
}

/** The pointer moved to `point`: the stroke grows and takes in the wires its new segment crosses. */
export function extendKnife(state: GestureState, context: GestureContext, drag: KnifeDrag, point: Point): GestureResult {
  return { state: { ...state, drag: extended(context, drag, point) }, layout: context.layout, transaction: null };
}

/**
 * The button came up at `point`: the crossed wires are disconnected in one
 * transaction, and a selected wire among them is deselected. Nothing is cut
 * when the knife key is no longer held (it came up first) or nothing was
 * crossed, e.g. a click without movement.
 */
export function finishKnife(state: GestureState, context: GestureContext, drag: KnifeDrag, point: Point): GestureResult {
  const released: GestureState = { ...state, drag: null };
  const final = extended(context, drag, point);
  if (state.hold !== "knife" || final.cut.length === 0) return { state: released, layout: context.layout, transaction: null };
  const selectedWire = state.selection.wire;
  const selection = selectedWire !== null && final.cut.some((to) => sameInput(to, selectedWire)) ? EMPTY_SELECTION : state.selection;
  return { state: { ...released, selection }, layout: context.layout, transaction: cutCommands(final.cut) };
}

/**
 * One `wire/disconnect` per cut wire. Several wires into one node go highest
 * input first, so the inputs not yet disconnected keep their numbers while a
 * multi-input closes up (ADR 0008), and undo restores the list in order.
 */
export function cutCommands(cut: readonly InputRef[]): Command[] {
  const ordered = [...cut].sort((a, b) => (a.node === b.node ? b.input - a.input : a.node < b.node ? -1 : 1));
  return ordered.map((to) => ({ type: "wire/disconnect", to }));
}

function extended(context: GestureContext, drag: KnifeDrag, point: Point): KnifeDrag {
  const last = drag.stroke[drag.stroke.length - 1];
  if (last === undefined || (last.x === point.x && last.y === point.y)) return drag;
  const cut = [...drag.cut];
  for (const wire of context.scene.wires) {
    if (cut.some((to) => sameInput(to, wire.to))) continue;
    if (segmentCrossesCurve(last, point, wire)) cut.push(wire.to);
  }
  return { kind: "knife", stroke: [...drag.stroke, point], cut };
}

function sameInput(a: InputRef, b: InputRef): boolean {
  return a.node === b.node && a.input === b.input;
}
