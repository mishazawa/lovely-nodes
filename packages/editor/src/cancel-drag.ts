import type { GestureContext, GestureResult, GestureState } from "./gesture.js";

/**
 * Drops the drag under way without a transaction (Esc, or the browser
 * cancelling the pointer). Pure:
 * - moved nodes go back to where they started;
 * - a moved or resized box or note goes back, with the nodes it carried;
 * - a selection box gives back the selection from before it;
 * - a wire being dragged is dropped, the graph untouched;
 * - a knife stroke is dropped and cuts nothing;
 * - a wire stroke is dropped and wires nothing;
 * - an Alt+click dot is dropped and inserts nothing.
 * Without a drag the state is returned as it is.
 */
export function cancelDrag(state: GestureState, context: GestureContext): GestureResult {
  const drag = state.drag;
  if (drag === null) return { state, layout: context.layout, transaction: null };
  const idle: GestureState = { ...state, drag: null };
  switch (drag.kind) {
    case "nodes":
      return { state: idle, layout: { ...context.layout, ...drag.start }, transaction: null };
    case "item":
      return { state: idle, layout: { ...context.layout, ...drag.start }, transaction: null, boxes: drag.startBoxes };
    case "box":
      return { state: { ...idle, selection: drag.base }, layout: context.layout, transaction: null };
    case "wire":
    case "knife":
    case "wireStroke":
    case "dot":
      return { state: idle, layout: context.layout, transaction: null };
  }
}
