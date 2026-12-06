import type { Path } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { Drag, GestureContext, GestureResult, GestureState } from "./gesture.js";
import { segmentEntersRect } from "./stroke-crossing.js";
import { planWireStroke, wireStrokeCommands } from "./wire-stroke-plan.js";

/**
 * Wire many nodes in one stroke (ARCHITECTURE "Editor gestures" → "Wire many
 * nodes in one stroke"). Pure. While the `wireStroke` hold key is down a press
 * anywhere starts a free-hand stroke; every node whose box it crosses is
 * visited, once, in the order the stroke reaches it (the scene highlights it),
 * and the wires `planWireStroke` makes of the visits are drawn dashed.
 * Releasing makes exactly those, as one transaction. Esc (`cancelDrag`) or
 * letting go of the key before the button wires nothing.
 */

type WireStrokeDrag = Extract<Drag, { kind: "wireStroke" }>;

/** A press with the wire-stroke key held: the stroke starts at `point`, nothing visited yet. */
export function startWireStroke(state: GestureState, context: GestureContext, point: Point): GestureResult {
  const drag: WireStrokeDrag = { kind: "wireStroke", stroke: [point], visited: [], wires: [] };
  return { state: { ...state, drag }, layout: context.layout, transaction: null };
}

/** The pointer moved to `point`: the stroke grows and visits the nodes its new segment crosses. */
export function extendWireStroke(state: GestureState, context: GestureContext, drag: WireStrokeDrag, point: Point): GestureResult {
  return { state: { ...state, drag: extended(context, drag, point) }, layout: context.layout, transaction: null };
}

/**
 * The button came up at `point`: the planned wires are made in one
 * transaction of `wire/connect`. Nothing is made when the key is no longer
 * held (it came up first) or there is nothing to wire, e.g. one node visited.
 */
export function finishWireStroke(state: GestureState, context: GestureContext, drag: WireStrokeDrag, point: Point): GestureResult {
  const released: GestureState = { ...state, drag: null };
  const final = extended(context, drag, point);
  if (state.hold !== "wireStroke" || final.wires.length === 0) return { state: released, layout: context.layout, transaction: null };
  return { state: released, layout: context.layout, transaction: wireStrokeCommands(final.wires) };
}

/**
 * The drag with `point` added: the nodes the new segment crosses, not visited
 * before, join the visits in the order the segment reaches them, and the
 * wires are planned again. Without node types nothing is planned.
 */
function extended(context: GestureContext, drag: WireStrokeDrag, point: Point): WireStrokeDrag {
  const last = drag.stroke[drag.stroke.length - 1];
  if (last === undefined || (last.x === point.x && last.y === point.y)) return drag;
  const reached: { path: Path; at: number }[] = [];
  for (const node of context.scene.nodes) {
    if (drag.visited.includes(node.path)) continue;
    const at = segmentEntersRect(last, point, node.box);
    if (at !== null) reached.push({ path: node.path, at });
  }
  reached.sort((a, b) => a.at - b.at);
  const visited = [...drag.visited, ...reached.map((hit) => hit.path)];
  const stroke = [...drag.stroke, point];
  if (reached.length === 0) return { ...drag, stroke };
  const types = context.types;
  const wires = types === undefined ? [] : planWireStroke({ graph: context.graph, types, visited });
  return { kind: "wireStroke", stroke, visited, wires };
}
