import type { Path } from "@lovely-nodes/core";
import type { Point, Rect } from "./geometry.js";

/**
 * A network box (ADR 0015): a titled, coloured frame grouping nodes of one
 * network. `rect` is the expanded frame, title bar included at its top;
 * collapsed, only the title bar is drawn and the box's nodes and notes hide.
 */
export type NetworkBox = {
  readonly rect: Rect;
  readonly title: string;
  /** A CSS colour. */
  readonly colour: string;
  readonly collapsed: boolean;
};

/** A sticky note: plain text in a coloured rectangle; collapsed, only its first line shows. */
export type StickyNote = {
  readonly rect: Rect;
  readonly text: string;
  readonly colour: string;
  readonly collapsed: boolean;
  /** The box it belongs to (it moves and hides with it), or null. */
  readonly box: string | null;
};

/** The boxes and notes of one network. Ids are unique within the network (`box1`, `note1`). */
export type NetworkBoxesAndNotes = {
  readonly boxes: Readonly<Record<string, NetworkBox>>;
  readonly notes: Readonly<Record<string, StickyNote>>;
  /** Membership, node path → box id: one box per node, no nesting. */
  readonly members: Readonly<Record<Path, string>>;
};

/**
 * Editor data next to node positions (ADR 0015), keyed by network path. It
 * never goes into the graph; it follows rename and delete events, and every
 * change to it is an editor history entry.
 */
export type BoxesAndNotes = Readonly<Record<Path, NetworkBoxesAndNotes>>;

/** A box or a note of the current network. */
export type NetworkItemRef = { readonly type: "box" | "note"; readonly id: string };

export const EMPTY_BOXES_AND_NOTES: BoxesAndNotes = {};
export const EMPTY_NETWORK_ITEMS: NetworkBoxesAndNotes = { boxes: {}, notes: {}, members: {} };

/** Height of a box's title bar, which is all a collapsed box shows. */
export const BOX_TITLE_HEIGHT = 22;
/** Room kept between a box's edge and the nodes inside it. */
export const BOX_PADDING = 20;
/** Size of an empty box made with nothing selected. */
export const EMPTY_BOX_SIZE = { width: 300, height: 200 } as const;
export const NOTE_SIZE = { width: 200, height: 100 } as const;
/** Height of one line of note text, and of a collapsed note. */
export const NOTE_LINE_HEIGHT = 18;
/** The collapse toggle and colour swatch in a title bar. */
export const ITEM_BUTTON_SIZE = 14;
/** The drag handle at an item's bottom-right corner. */
export const RESIZE_HANDLE_SIZE = 12;
export const MIN_ITEM_SIZE = { width: 80, height: 40 } as const;

export const BOX_COLOURS: readonly string[] = ["#5b6573", "#3f6690", "#3f7a52", "#8a6a2f", "#8b4545", "#69518f"];
export const NOTE_COLOURS: readonly string[] = ["#e9d870", "#a9d69c", "#9cc4e8", "#eba79e", "#d6d6d6"];

/** The items of `network`, empty when it has none. */
export function itemsIn(data: BoxesAndNotes, network: Path): NetworkBoxesAndNotes {
  return data[network] ?? EMPTY_NETWORK_ITEMS;
}

/** `data` with `network`'s items replaced; a network left empty is dropped. */
export function withItems(data: BoxesAndNotes, network: Path, items: NetworkBoxesAndNotes): BoxesAndNotes {
  const next: Record<Path, NetworkBoxesAndNotes> = { ...data };
  if (isEmpty(items)) delete next[network];
  else next[network] = items;
  return next;
}

function isEmpty(items: NetworkBoxesAndNotes): boolean {
  return Object.keys(items.boxes).length === 0 && Object.keys(items.notes).length === 0 && Object.keys(items.members).length === 0;
}

/** The first `prefix` + number not used as a key, e.g. `box1`. */
export function nextId(taken: Readonly<Record<string, unknown>>, prefix: string): string {
  let index = 1;
  while (taken[`${prefix}${index}`] !== undefined) index++;
  return `${prefix}${index}`;
}

/** The nodes in box `id`, in membership order. */
export function membersOf(items: NetworkBoxesAndNotes, id: string): Path[] {
  const paths: Path[] = [];
  for (const [path, box] of Object.entries(items.members)) {
    if (box === id) paths.push(path);
  }
  return paths;
}

/** The notes in box `id`. */
export function notesOf(items: NetworkBoxesAndNotes, id: string): string[] {
  const ids: string[] = [];
  for (const [noteId, note] of Object.entries(items.notes)) {
    if (note.box === id) ids.push(noteId);
  }
  return ids;
}

/** What is drawn of a box: the whole frame, or only its title bar when collapsed. */
export function drawnBoxRect(box: NetworkBox): Rect {
  return box.collapsed ? { ...box.rect, height: BOX_TITLE_HEIGHT } : box.rect;
}

/** What is drawn of a note: the whole rectangle, or one line when collapsed. */
export function drawnNoteRect(note: StickyNote): Rect {
  return note.collapsed ? { ...note.rect, height: NOTE_LINE_HEIGHT + 4 } : note.rect;
}

/** True when the note is hidden inside a collapsed box. */
export function isNoteHidden(items: NetworkBoxesAndNotes, note: StickyNote): boolean {
  return note.box !== null && items.boxes[note.box]?.collapsed === true;
}

/**
 * The last expanded box (drawn on top) whose frame contains `point`, or null.
 * Collapsed boxes take nothing in.
 */
export function boxAt(items: NetworkBoxesAndNotes, point: Point): string | null {
  let found: string | null = null;
  for (const [id, box] of Object.entries(items.boxes)) {
    if (!box.collapsed && contains(box.rect, point)) found = id;
  }
  return found;
}

/** `rect` grown, if needed, to hold `inner` with `BOX_PADDING` around it and the title bar above it. */
export function growToFit(rect: Rect, inner: Rect): Rect {
  const left = Math.min(rect.x, inner.x - BOX_PADDING);
  const top = Math.min(rect.y, inner.y - BOX_PADDING - BOX_TITLE_HEIGHT);
  const right = Math.max(rect.x + rect.width, inner.x + inner.width + BOX_PADDING);
  const bottom = Math.max(rect.y + rect.height, inner.y + inner.height + BOX_PADDING);
  if (left === rect.x && top === rect.y && right === rect.x + rect.width && bottom === rect.y + rect.height) return rect;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function centreOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function contains(rect: Rect, point: Point): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function sameItem(a: NetworkItemRef | null | undefined, b: NetworkItemRef | null | undefined): boolean {
  return a !== null && a !== undefined && b !== null && b !== undefined && a.type === b.type && a.id === b.id;
}
