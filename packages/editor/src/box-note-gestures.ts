import type { Path } from "@lovely-nodes/core";
import {
  boxAroundNodes,
  createNote,
  deleteItem,
  dropNote,
  moveItem,
  nextColour,
  resizeItem,
  setItemColour,
  toggleCollapsed,
} from "./box-note-edits.js";
import { EMPTY_BOXES_AND_NOTES, itemsIn, membersOf, type BoxesAndNotes, type NetworkItemRef } from "./boxes-notes.js";
import type { ItemHit } from "./boxes-notes-scene.js";
import type { Point } from "./geometry.js";
import type { Drag, GestureContext, GestureResult, GestureState } from "./gesture.js";
import type { KeyPress } from "./key-gestures.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, type Selection } from "./scene.js";
import { removeNodes } from "./selection.js";

type ItemDrag = Extract<Drag, { kind: "item" }>;

/**
 * Primary-button press on a network box or sticky note. Pure.
 * - the collapse toggle collapses or expands it (a collapsing box's nodes leave the selection);
 * - the colour swatch moves it to the next colour of its palette;
 * - the corner handle starts a resize;
 * - anywhere else (a box's title bar or body, a note's body) selects it in place
 *   of nodes and starts moving it; a box takes its nodes and notes along.
 * Toggle and swatch change the boxes at once: the view records that as one entry.
 */
export function pressItem(state: GestureState, context: GestureContext, hit: ItemHit, point: Point): GestureResult {
  const network = context.scene.view.network;
  const boxes = context.boxes ?? EMPTY_BOXES_AND_NOTES;
  const idle: GestureState = { ...state, drag: null };
  switch (hit.part) {
    case "collapse": {
      const next = toggleCollapsed(boxes, network, hit.item);
      const collapsed = hit.item.type === "box" && itemsIn(next, network).boxes[hit.item.id]?.collapsed === true;
      const selection = collapsed ? removeNodes(state.selection, membersOf(itemsIn(next, network), hit.item.id)) : state.selection;
      return { state: { ...idle, selection }, layout: context.layout, transaction: null, boxes: next };
    }
    case "colour":
      return { state: idle, layout: context.layout, transaction: null, boxes: setItemColour(boxes, network, hit.item, nextColour(boxes, network, hit.item)) };
    case "resize":
    case "title":
    case "body": {
      const mode = hit.part === "resize" ? "resize" : "move";
      const start = mode === "move" && hit.item.type === "box" ? positionsOf(context.layout, membersOf(itemsIn(boxes, network), hit.item.id)) : {};
      const drag: ItemDrag = { kind: "item", item: hit.item, mode, origin: point, startBoxes: boxes, start, moved: false };
      return { state: { selection: EMPTY_SELECTION, drag, item: hit.item }, layout: context.layout, transaction: null };
    }
  }
}

/** Pointer moved while a box or note is held: moves (a box with its nodes and notes) or resizes it from where it started. */
export function dragItem(state: GestureState, context: GestureContext, drag: ItemDrag, point: Point): GestureResult {
  const network = context.scene.view.network;
  const dx = point.x - drag.origin.x;
  const dy = point.y - drag.origin.y;
  const moved = drag.moved || dx !== 0 || dy !== 0;
  const next: GestureState = { ...state, drag: { ...drag, moved } };
  if (drag.mode === "resize") {
    return { state: next, layout: context.layout, transaction: null, boxes: resizeItem(drag.startBoxes, network, drag.item, dx, dy) };
  }
  const result = moveItem(drag.startBoxes, { ...context.layout, ...drag.start }, network, drag.item, dx, dy);
  return { state: next, layout: result.layout, transaction: null, boxes: result.data };
}

/**
 * Button released over a held box or note: a moved note joins the box it was
 * dropped in or leaves its own. The view records the whole drag as one entry.
 */
export function releaseItem(state: GestureState, context: GestureContext, drag: ItemDrag): GestureResult {
  const released: GestureState = { ...state, drag: null };
  const boxes = context.boxes ?? EMPTY_BOXES_AND_NOTES;
  if (drag.item.type !== "note" || drag.mode !== "move" || !drag.moved) return { state: released, layout: context.layout, transaction: null };
  return { state: released, layout: context.layout, transaction: null, boxes: dropNote(boxes, context.scene.view.network, drag.item.id) };
}

/** What a box or note key changes: the new boxes and notes, and the item selected after it. */
export type BoxNoteKeyResult = {
  readonly boxes: BoxesAndNotes;
  readonly item: NetworkItemRef | null;
};

export type BoxNoteKeyInput = {
  readonly selection: Selection;
  readonly item: NetworkItemRef | null;
  readonly boxes: BoxesAndNotes;
  readonly layout: Layout;
  readonly network: Path;
  /** The pointer in network space: where an empty box or a new note goes. */
  readonly at: Point;
};

/**
 * Keys for boxes and notes, or null for keys they leave alone (Houdini's):
 * - Shift+O boxes the selected nodes (an empty box at the pointer when none are selected);
 * - Shift+P puts a new sticky note at the pointer and selects it;
 * - Delete / Backspace removes the selected box (its nodes stay) or note.
 */
export function boxNoteKeyAction(press: KeyPress, input: BoxNoteKeyInput): BoxNoteKeyResult | null {
  const command = press.meta || press.ctrl;
  if (command) return null;
  const key = press.key.toLowerCase();
  if (press.shift && key === "o") {
    const created = boxAroundNodes(input.boxes, input.network, input.selection.nodes, input.layout, input.at);
    return { boxes: created.data, item: null };
  }
  if (press.shift && key === "p") {
    const created = createNote(input.boxes, input.network, input.at);
    return { boxes: created.data, item: { type: "note", id: created.id } };
  }
  if ((press.key === "Delete" || press.key === "Backspace") && input.item !== null) {
    return { boxes: deleteItem(input.boxes, input.network, input.item), item: null };
  }
  return null;
}

function positionsOf(layout: Layout, paths: readonly Path[]): Layout {
  const positions: Record<Path, Point> = {};
  for (const path of paths) {
    const position = layout[path];
    if (position !== undefined) positions[path] = position;
  }
  return positions;
}
