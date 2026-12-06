import type { Path } from "@lovely-nodes/core";
import {
  BOX_COLOURS,
  BOX_TITLE_HEIGHT,
  EMPTY_BOX_SIZE,
  MIN_ITEM_SIZE,
  NOTE_COLOURS,
  NOTE_SIZE,
  boxAt,
  centreOf,
  drawnNoteRect,
  growToFit,
  itemsIn,
  membersOf,
  nextId,
  notesOf,
  withItems,
  type BoxesAndNotes,
  type NetworkBox,
  type NetworkBoxesAndNotes,
  type NetworkItemRef,
  type StickyNote,
} from "./boxes-notes.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point, type Rect } from "./geometry.js";
import type { Layout } from "./layout.js";

/*
 * Pure edits of boxes and notes (ARCHITECTURE "Network boxes, sticky notes,
 * dots"). Each takes the whole editor data and the network it edits and
 * returns new data; an edit that changes nothing returns `data` itself, so a
 * caller can tell by reference whether there is anything to record.
 */

/** Where a node is drawn, from its position. */
export function nodeRect(position: Point): Rect {
  return { x: position.x, y: position.y, width: NODE_WIDTH, height: NODE_HEIGHT };
}

/**
 * A new box around `paths` (Shift+O), fitted to their nodes with padding and
 * a title bar; the nodes leave any box they were in. With no positioned node,
 * an empty box is made with its top-left corner at `at`.
 */
export function boxAroundNodes(
  data: BoxesAndNotes,
  network: Path,
  paths: readonly Path[],
  layout: Layout,
  at: Point,
): { readonly data: BoxesAndNotes; readonly id: string } {
  const items = itemsIn(data, network);
  const id = nextId(items.boxes, "box");
  let rect: Rect | null = null;
  const members: Record<Path, string> = { ...items.members };
  for (const path of paths) {
    const position = layout[path];
    if (position === undefined) continue;
    const inner = nodeRect(position);
    rect = rect === null ? growToFit({ ...inner, width: 0, height: 0 }, inner) : growToFit(rect, inner);
    members[path] = id;
  }
  const box: NetworkBox = {
    rect: rect ?? { x: at.x, y: at.y, ...EMPTY_BOX_SIZE },
    title: "",
    colour: BOX_COLOURS[0] ?? "#5b6573",
    collapsed: false,
  };
  return { data: withItems(data, network, { ...items, boxes: { ...items.boxes, [id]: box }, members }), id };
}

/**
 * After nodes were dropped: a node whose centre lies inside an expanded box
 * joins it (leaving any other) and the box grows to hold it; a node dropped
 * outside its box leaves it. Members of collapsed boxes are hidden and stay.
 */
export function dropNodes(data: BoxesAndNotes, network: Path, paths: readonly Path[], layout: Layout): BoxesAndNotes {
  const items = itemsIn(data, network);
  const boxes: Record<string, NetworkBox> = { ...items.boxes };
  const members: Record<Path, string> = { ...items.members };
  let changed = false;
  for (const path of paths) {
    const position = layout[path];
    if (position === undefined) continue;
    const current = members[path];
    if (current !== undefined && boxes[current]?.collapsed === true) continue;
    const rect = nodeRect(position);
    const target = boxAt({ ...items, boxes }, centreOf(rect));
    if (target === null) {
      if (current !== undefined) {
        delete members[path];
        changed = true;
      }
      continue;
    }
    if (current !== target) {
      members[path] = target;
      changed = true;
    }
    const box = boxes[target];
    if (box === undefined) continue;
    const grown = growToFit(box.rect, rect);
    if (grown !== box.rect) {
      boxes[target] = { ...box, rect: grown };
      changed = true;
    }
  }
  return changed ? withItems(data, network, { ...items, boxes, members }) : data;
}

/** A new note with its top-left corner at `at` (Shift+P); inside an expanded box it belongs to it. */
export function createNote(data: BoxesAndNotes, network: Path, at: Point): { readonly data: BoxesAndNotes; readonly id: string } {
  const items = itemsIn(data, network);
  const id = nextId(items.notes, "note");
  const rect = { x: at.x, y: at.y, ...NOTE_SIZE };
  const note: StickyNote = { rect, text: "", colour: NOTE_COLOURS[0] ?? "#e9d870", collapsed: false, box: null };
  const created = withItems(data, network, { ...items, notes: { ...items.notes, [id]: note } });
  return { data: dropNote(created, network, id), id };
}

/** After a note was dropped: it joins the expanded box under its centre (which grows to hold it), or leaves its box. */
export function dropNote(data: BoxesAndNotes, network: Path, id: string): BoxesAndNotes {
  const items = itemsIn(data, network);
  const note = items.notes[id];
  if (note === undefined) return data;
  const rect = drawnNoteRect(note);
  const target = boxAt(items, centreOf(rect));
  let boxes = items.boxes;
  if (target !== null) {
    const box = items.boxes[target];
    if (box !== undefined) {
      const grown = growToFit(box.rect, rect);
      if (grown !== box.rect) boxes = { ...boxes, [target]: { ...box, rect: grown } };
    }
  }
  if (target === note.box && boxes === items.boxes) return data;
  return withItems(data, network, { ...items, boxes, notes: { ...items.notes, [id]: { ...note, box: target } } });
}

/**
 * Moves an item by (dx, dy) from where it is in `data` and `layout`. A box
 * takes its nodes (their positions in the returned layout) and its notes with it.
 */
export function moveItem(
  data: BoxesAndNotes,
  layout: Layout,
  network: Path,
  item: NetworkItemRef,
  dx: number,
  dy: number,
): { readonly data: BoxesAndNotes; readonly layout: Layout } {
  const items = itemsIn(data, network);
  if (dx === 0 && dy === 0) return { data, layout };
  if (item.type === "note") {
    const note = items.notes[item.id];
    if (note === undefined) return { data, layout };
    const notes = { ...items.notes, [item.id]: { ...note, rect: shifted(note.rect, dx, dy) } };
    return { data: withItems(data, network, { ...items, notes }), layout };
  }
  const box = items.boxes[item.id];
  if (box === undefined) return { data, layout };
  const moved: Record<Path, Point> = { ...layout };
  for (const path of membersOf(items, item.id)) {
    const position = layout[path];
    if (position !== undefined) moved[path] = { x: position.x + dx, y: position.y + dy };
  }
  const notes: Record<string, StickyNote> = { ...items.notes };
  for (const noteId of notesOf(items, item.id)) {
    const note = notes[noteId];
    if (note !== undefined) notes[noteId] = { ...note, rect: shifted(note.rect, dx, dy) };
  }
  const boxes = { ...items.boxes, [item.id]: { ...box, rect: shifted(box.rect, dx, dy) } };
  return { data: withItems(data, network, { ...items, boxes, notes }), layout: moved };
}

/** Resizes an item by (dx, dy) at its bottom-right corner, never below `MIN_ITEM_SIZE`. */
export function resizeItem(data: BoxesAndNotes, network: Path, item: NetworkItemRef, dx: number, dy: number): BoxesAndNotes {
  return updateItem(data, network, item, (rect) => ({
    ...rect,
    width: Math.max(MIN_ITEM_SIZE.width, rect.width + dx),
    height: Math.max(MIN_ITEM_SIZE.height + (item.type === "box" ? BOX_TITLE_HEIGHT : 0), rect.height + dy),
  }));
}

/** Collapses an expanded item or expands a collapsed one. */
export function toggleCollapsed(data: BoxesAndNotes, network: Path, item: NetworkItemRef): BoxesAndNotes {
  const items = itemsIn(data, network);
  if (item.type === "box") {
    const box = items.boxes[item.id];
    if (box === undefined) return data;
    return withItems(data, network, { ...items, boxes: { ...items.boxes, [item.id]: { ...box, collapsed: !box.collapsed } } });
  }
  const note = items.notes[item.id];
  if (note === undefined) return data;
  return withItems(data, network, { ...items, notes: { ...items.notes, [item.id]: { ...note, collapsed: !note.collapsed } } });
}

/** Sets a box's title or a note's text. */
export function setItemText(data: BoxesAndNotes, network: Path, item: NetworkItemRef, text: string): BoxesAndNotes {
  const items = itemsIn(data, network);
  if (item.type === "box") {
    const box = items.boxes[item.id];
    if (box === undefined || box.title === text) return data;
    return withItems(data, network, { ...items, boxes: { ...items.boxes, [item.id]: { ...box, title: text } } });
  }
  const note = items.notes[item.id];
  if (note === undefined || note.text === text) return data;
  return withItems(data, network, { ...items, notes: { ...items.notes, [item.id]: { ...note, text } } });
}

export function setItemColour(data: BoxesAndNotes, network: Path, item: NetworkItemRef, colour: string): BoxesAndNotes {
  const items = itemsIn(data, network);
  if (item.type === "box") {
    const box = items.boxes[item.id];
    if (box === undefined || box.colour === colour) return data;
    return withItems(data, network, { ...items, boxes: { ...items.boxes, [item.id]: { ...box, colour } } });
  }
  const note = items.notes[item.id];
  if (note === undefined || note.colour === colour) return data;
  return withItems(data, network, { ...items, notes: { ...items.notes, [item.id]: { ...note, colour } } });
}

/** The colour after the item's current one in its palette (a click on the swatch). */
export function nextColour(data: BoxesAndNotes, network: Path, item: NetworkItemRef): string {
  const items = itemsIn(data, network);
  const palette = item.type === "box" ? BOX_COLOURS : NOTE_COLOURS;
  const current = item.type === "box" ? items.boxes[item.id]?.colour : items.notes[item.id]?.colour;
  const index = current === undefined ? -1 : palette.indexOf(current);
  return palette[(index + 1) % palette.length] ?? current ?? "";
}

/** Deletes a box (its nodes stay, outside any box; its notes stay, boxless) or a note. */
export function deleteItem(data: BoxesAndNotes, network: Path, item: NetworkItemRef): BoxesAndNotes {
  const items = itemsIn(data, network);
  if (item.type === "note") {
    if (items.notes[item.id] === undefined) return data;
    const notes = { ...items.notes };
    delete notes[item.id];
    return withItems(data, network, { ...items, notes });
  }
  if (items.boxes[item.id] === undefined) return data;
  const boxes = { ...items.boxes };
  delete boxes[item.id];
  const members: Record<Path, string> = {};
  for (const [path, box] of Object.entries(items.members)) {
    if (box !== item.id) members[path] = box;
  }
  const notes: Record<string, StickyNote> = {};
  for (const [noteId, note] of Object.entries(items.notes)) notes[noteId] = note.box === item.id ? { ...note, box: null } : note;
  return withItems(data, network, { boxes, notes, members });
}

function updateItem(data: BoxesAndNotes, network: Path, item: NetworkItemRef, change: (rect: Rect) => Rect): BoxesAndNotes {
  const items: NetworkBoxesAndNotes = itemsIn(data, network);
  if (item.type === "box") {
    const box = items.boxes[item.id];
    if (box === undefined) return data;
    return withItems(data, network, { ...items, boxes: { ...items.boxes, [item.id]: { ...box, rect: change(box.rect) } } });
  }
  const note = items.notes[item.id];
  if (note === undefined) return data;
  return withItems(data, network, { ...items, notes: { ...items.notes, [item.id]: { ...note, rect: change(note.rect) } } });
}

function shifted(rect: Rect, dx: number, dy: number): Rect {
  return { ...rect, x: rect.x + dx, y: rect.y + dy };
}

