import type { Path } from "@lovely-nodes/core";
import {
  BOX_TITLE_HEIGHT,
  ITEM_BUTTON_SIZE,
  RESIZE_HANDLE_SIZE,
  drawnBoxRect,
  drawnNoteRect,
  isNoteHidden,
  itemsIn,
  sameItem,
  type BoxesAndNotes,
  type NetworkItemRef,
} from "./boxes-notes.js";
import type { Point, Rect } from "./geometry.js";

/** Which part of a box or note a press lands on. */
export type ItemPart = "body" | "title" | "collapse" | "colour" | "resize";

/** A network box as drawn: collapsed, `rect` is only its title bar. */
export type SceneBox = {
  readonly id: string;
  readonly rect: Rect;
  readonly titleBar: Rect;
  readonly title: string;
  readonly colour: string;
  readonly collapsed: boolean;
  readonly selected: boolean;
  /** How many nodes it holds, shown on a collapsed box. */
  readonly memberCount: number;
  readonly collapseButton: Rect;
  readonly colourSwatch: Rect;
  /** Null while collapsed. */
  readonly resizeHandle: Rect | null;
};

/** A sticky note as drawn: collapsed, `rect` is one line high and `lines` holds only the first. */
export type SceneNote = {
  readonly id: string;
  readonly rect: Rect;
  readonly lines: readonly string[];
  readonly colour: string;
  readonly collapsed: boolean;
  readonly selected: boolean;
  readonly collapseButton: Rect;
  readonly colourSwatch: Rect;
  readonly resizeHandle: Rect | null;
};

export type SceneItems = {
  readonly boxes: readonly SceneBox[];
  readonly notes: readonly SceneNote[];
  /** Nodes hidden in a collapsed box → that box: they are not drawn and their wires end on its bar. */
  readonly hidden: ReadonlyMap<Path, SceneBox>;
};

/** The boxes and notes of `network` as drawn, and which nodes collapsed boxes hide. Pure. */
export function sceneItems(data: BoxesAndNotes, network: Path, selected: NetworkItemRef | null): SceneItems {
  const items = itemsIn(data, network);
  const boxes: SceneBox[] = [];
  const byId = new Map<string, SceneBox>();
  const counts = new Map<string, number>();
  for (const box of Object.values(items.members)) counts.set(box, (counts.get(box) ?? 0) + 1);
  for (const [id, box] of Object.entries(items.boxes)) {
    const rect = drawnBoxRect(box);
    const titleBar = { ...rect, height: BOX_TITLE_HEIGHT };
    const built: SceneBox = {
      id,
      rect,
      titleBar,
      title: box.title,
      colour: box.colour,
      collapsed: box.collapsed,
      selected: sameItem(selected, { type: "box", id }),
      memberCount: counts.get(id) ?? 0,
      collapseButton: leftButton(titleBar),
      colourSwatch: rightButton(titleBar),
      resizeHandle: box.collapsed ? null : resizeHandle(rect),
    };
    boxes.push(built);
    byId.set(id, built);
  }

  const hidden = new Map<Path, SceneBox>();
  for (const [path, id] of Object.entries(items.members)) {
    const box = byId.get(id);
    if (box !== undefined && box.collapsed) hidden.set(path, box);
  }

  const notes: SceneNote[] = [];
  for (const [id, note] of Object.entries(items.notes)) {
    if (isNoteHidden(items, note)) continue;
    const rect = drawnNoteRect(note);
    const lines = note.text.split("\n");
    notes.push({
      id,
      rect,
      lines: note.collapsed ? lines.slice(0, 1) : lines,
      colour: note.colour,
      collapsed: note.collapsed,
      selected: sameItem(selected, { type: "note", id }),
      collapseButton: leftButton(rect),
      colourSwatch: rightButton(rect),
      resizeHandle: note.collapsed ? null : resizeHandle(rect),
    });
  }
  return { boxes, notes, hidden };
}

/** Where a wire leaving a node hidden in `box` starts: the middle of the bar's bottom edge. */
export function barOutlet(box: SceneBox): Point {
  return { x: box.rect.x + box.rect.width / 2, y: box.rect.y + box.rect.height };
}

/** Where a wire into a node hidden in `box` ends: the middle of the bar's top edge. */
export function barInlet(box: SceneBox): Point {
  return { x: box.rect.x + box.rect.width / 2, y: box.rect.y };
}

/** The item parts a pointer can press, bottom first: boxes under notes, each body under its buttons. */
export function itemHitRegions(items: SceneItems): ItemHit[] {
  const hits: ItemHit[] = [];
  for (const box of items.boxes) {
    const item: NetworkItemRef = { type: "box", id: box.id };
    if (!box.collapsed) hits.push({ kind: "item", item, part: "body", rect: box.rect });
    hits.push({ kind: "item", item, part: "title", rect: box.titleBar });
    pushButtons(hits, item, box);
  }
  for (const note of items.notes) {
    const item: NetworkItemRef = { type: "note", id: note.id };
    hits.push({ kind: "item", item, part: "body", rect: note.rect });
    pushButtons(hits, item, note);
  }
  return hits;
}

/** A hit region on a box or note (one member of the scene's `HitRegion`). */
export type ItemHit = { readonly kind: "item"; readonly item: NetworkItemRef; readonly part: ItemPart; readonly rect: Rect };

function pushButtons(
  hits: ItemHit[],
  item: NetworkItemRef,
  drawn: { readonly collapseButton: Rect; readonly colourSwatch: Rect; readonly resizeHandle: Rect | null },
): void {
  hits.push({ kind: "item", item, part: "collapse", rect: drawn.collapseButton });
  hits.push({ kind: "item", item, part: "colour", rect: drawn.colourSwatch });
  if (drawn.resizeHandle !== null) hits.push({ kind: "item", item, part: "resize", rect: drawn.resizeHandle });
}

function leftButton(bar: Rect): Rect {
  return { x: bar.x + 4, y: bar.y + 4, width: ITEM_BUTTON_SIZE, height: ITEM_BUTTON_SIZE };
}

function rightButton(bar: Rect): Rect {
  return { x: bar.x + bar.width - ITEM_BUTTON_SIZE - 4, y: bar.y + 4, width: ITEM_BUTTON_SIZE, height: ITEM_BUTTON_SIZE };
}

function resizeHandle(rect: Rect): Rect {
  return {
    x: rect.x + rect.width - RESIZE_HANDLE_SIZE,
    y: rect.y + rect.height - RESIZE_HANDLE_SIZE,
    width: RESIZE_HANDLE_SIZE,
    height: RESIZE_HANDLE_SIZE,
  };
}
