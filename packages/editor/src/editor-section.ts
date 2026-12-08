import { ROOT, type Graph, type Path } from "@lovely-nodes/core";
import type { BoxesAndNotes, NetworkBox, NetworkBoxesAndNotes, StickyNote } from "./boxes-notes.js";
import type { Point, Rect } from "./geometry.js";
import type { Layout } from "./layout.js";
import { fitAppearances, type Appearances, type NodeAppearance } from "./node-appearance.js";
import { isNodeShape } from "./node-shape.js";
import { START_NAVIGATION, isNetwork, nearestNetwork, type Navigation, type ViewTransform } from "./navigation.js";
import { MAX_SCALE, MIN_SCALE } from "./view.js";

/**
 * The editor's data for one graph (ADR 0015): node positions, network boxes and
 * sticky notes, node colours and shapes (ADR 0033, ADR 0034), the current network and the view of every network seen. It is
 * the `editor` section of a scene file; core never reads it.
 */
export type EditorData = {
  readonly layout: Layout;
  readonly boxes: BoxesAndNotes;
  /** Node colours and shapes by path (ADR 0033, ADR 0034); none when left out. */
  readonly appearance?: Appearances;
  readonly navigation: Navigation;
};

export const EMPTY_EDITOR_DATA: EditorData = { layout: {}, boxes: {}, appearance: {}, navigation: START_NAVIGATION };

/**
 * The editor section's own version, independent of core's format version.
 * 1 held one view; 2 added the current network and per-network views (both were
 * the playground's stored editor state); 3 added boxes and notes; 4 added node
 * appearances (colours, ADR 0033, and shapes, ADR 0034).
 */
export const EDITOR_SECTION_VERSION = 4;

/** The stored boxes and notes of one network, as `NetworkBoxesAndNotes`. */
export type NetworkItemsDocument = {
  readonly boxes: Readonly<Record<string, NetworkBox>>;
  readonly notes: Readonly<Record<string, StickyNote>>;
  readonly members: Readonly<Record<Path, string>>;
};

/** The `editor` section as written: plain JSON, keys sorted so saves are stable. */
export type EditorSection = {
  readonly version: typeof EDITOR_SECTION_VERSION;
  readonly network: Path;
  readonly views: Readonly<Record<Path, ViewTransform>>;
  readonly positions: Readonly<Record<Path, Point>>;
  readonly boxes: Readonly<Record<Path, NetworkItemsDocument>>;
  /** Per node path, how the user made it look; nodes left as their type says are absent. */
  readonly appearance: Readonly<Record<Path, NodeAppearance>>;
};

/** Why an editor section could not be read; the graph beside it is unaffected. */
export type EditorSectionError =
  | { readonly type: "not-an-object" }
  | { readonly type: "unknown-version" }
  | { readonly type: "newer-version"; readonly version: number };

export type EditorSectionResult =
  | { readonly ok: true; readonly data: EditorData }
  | { readonly ok: false; readonly error: EditorSectionError };

/** Turns a section of version N into one of version N + 1. Pure; input is unchecked. */
export type EditorSectionMigration = (section: Readonly<Record<string, unknown>>) => Record<string, unknown>;

/**
 * The migration hook: `EDITOR_SECTION_MIGRATIONS[0]` takes version 1 to 2, and
 * so on. A new version appends a migration here and bumps `EDITOR_SECTION_VERSION`.
 */
export const EDITOR_SECTION_MIGRATIONS: readonly EditorSectionMigration[] = [
  migrate1to2,
  migrate2to3,
  migrate3to4,
];

/** Version 1 held one view, of the network it names; it becomes that network's view. */
function migrate1to2(section: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const { view, ...rest } = section;
  const transform = readTransform(view);
  const network = isRecord(view) ? view["network"] : undefined;
  if (transform === null || !isPath(network)) return { ...rest, version: 2, network: ROOT, views: {} };
  return { ...rest, version: 2, network, views: { [network]: transform } };
}

/** Version 3 added boxes and notes; older sections have none. */
function migrate2to3(section: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return { ...section, version: 3, boxes: {} };
}

/** Version 4 added node appearances (ADR 0033); older sections have none. */
function migrate3to4(section: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return { ...section, version: 4, appearance: {} };
}

/**
 * `data` cut down to `graph`: positions and appearances of nodes, views and boxes of networks,
 * and memberships of nodes that are not in the graph are dropped, and a current
 * network that is gone becomes its nearest existing ancestor. The editor keeps
 * stale entries for undo; a saved or loaded scene has no history to need them.
 */
export function fitEditorData(data: EditorData, graph: Graph): EditorData {
  const layout: Record<Path, Point> = {};
  for (const [path, position] of Object.entries(data.layout)) {
    if (graph.nodes[path] !== undefined) layout[path] = position;
  }
  const views: Record<Path, ViewTransform> = {};
  for (const [network, view] of Object.entries(data.navigation.views)) {
    if (isNetwork(graph, network)) views[network] = view;
  }
  const boxes: Record<Path, NetworkBoxesAndNotes> = {};
  for (const [network, items] of Object.entries(data.boxes)) {
    if (!isNetwork(graph, network)) continue;
    const members: Record<Path, string> = {};
    for (const [path, box] of Object.entries(items.members)) {
      if (graph.nodes[path] !== undefined) members[path] = box;
    }
    boxes[network] = { ...items, members };
  }
  const appearance = fitAppearances(data.appearance ?? {}, graph);
  return { layout, boxes, appearance, navigation: { network: nearestNetwork(graph, data.navigation.network), views } };
}

/** The `editor` section to save beside `graph` (format v1 JSON) in a scene file. */
export function saveEditorSection(data: EditorData, graph: Graph): EditorSection {
  const fitted = fitEditorData(data, graph);
  const positions: Record<Path, Point> = {};
  for (const path of sortedKeys(fitted.layout)) {
    const position = fitted.layout[path];
    if (position !== undefined) positions[path] = { x: position.x, y: position.y };
  }
  const views: Record<Path, ViewTransform> = {};
  for (const network of sortedKeys(fitted.navigation.views)) {
    const view = fitted.navigation.views[network];
    if (view !== undefined) views[network] = { x: view.x, y: view.y, scale: view.scale };
  }
  const boxes: Record<Path, NetworkItemsDocument> = {};
  for (const network of sortedKeys(fitted.boxes)) {
    const items = fitted.boxes[network];
    if (items !== undefined) boxes[network] = saveNetworkItems(items);
  }
  const appearance: Record<Path, NodeAppearance> = {};
  const fittedAppearance = fitted.appearance ?? {};
  for (const path of sortedKeys(fittedAppearance)) {
    const stored = fittedAppearance[path];
    if (stored !== undefined) appearance[path] = saveAppearance(stored);
  }
  return { version: EDITOR_SECTION_VERSION, network: fitted.navigation.network, views, positions, boxes, appearance };
}

/** One node's appearance as written: its fields in a fixed order. */
function saveAppearance(appearance: NodeAppearance): NodeAppearance {
  return {
    ...(appearance.colour === undefined ? {} : { colour: appearance.colour }),
    ...(appearance.shape === undefined ? {} : { shape: appearance.shape }),
  };
}

function saveNetworkItems(items: NetworkBoxesAndNotes): NetworkItemsDocument {
  const boxes: Record<string, NetworkBox> = {};
  for (const id of sortedKeys(items.boxes)) {
    const box = items.boxes[id];
    if (box === undefined) continue;
    boxes[id] = { rect: copyRect(box.rect), title: box.title, colour: box.colour, collapsed: box.collapsed };
  }
  const notes: Record<string, StickyNote> = {};
  for (const id of sortedKeys(items.notes)) {
    const note = items.notes[id];
    if (note === undefined) continue;
    notes[id] = { rect: copyRect(note.rect), text: note.text, colour: note.colour, collapsed: note.collapsed, box: note.box };
  }
  const members: Record<Path, string> = {};
  for (const path of sortedKeys(items.members)) {
    const box = items.members[path];
    if (box !== undefined) members[path] = box;
  }
  return { boxes, notes, members };
}

/**
 * Reads an `editor` section (the parsed JSON value), migrating older versions.
 * A missing, invalid or newer `version` is an error. Inside a section, broken
 * entries are dropped rather than failing the load: a broken position is
 * auto-laid out, a broken view is framed, a broken network becomes the root, a
 * broken box or note is left out, and memberships and note boxes that name a
 * missing box are cleared.
 */
export function parseEditorSection(value: unknown): EditorSectionResult {
  if (!isRecord(value)) return { ok: false, error: { type: "not-an-object" } };
  const version = value["version"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: { type: "unknown-version" } };
  }
  if (version > EDITOR_SECTION_VERSION) return { ok: false, error: { type: "newer-version", version } };

  let section: Readonly<Record<string, unknown>> = value;
  for (let index = version - 1; index < EDITOR_SECTION_MIGRATIONS.length; index++) {
    const migrate = EDITOR_SECTION_MIGRATIONS[index];
    if (migrate !== undefined) section = migrate(section);
  }

  const network = section["network"];
  return {
    ok: true,
    data: {
      layout: readPositions(section["positions"]),
      boxes: readBoxesAndNotes(section["boxes"]),
      appearance: readAppearances(section["appearance"]),
      navigation: { network: isPath(network) ? network : ROOT, views: readViews(section["views"]) },
    },
  };
}

function readViews(value: unknown): Record<Path, ViewTransform> {
  const views: Record<Path, ViewTransform> = {};
  if (!isRecord(value)) return views;
  for (const [network, stored] of Object.entries(value)) {
    const transform = readTransform(stored);
    if (isPath(network) && transform !== null) views[network] = transform;
  }
  return views;
}

function readTransform(value: unknown): ViewTransform | null {
  if (!isRecord(value)) return null;
  const x = value["x"];
  const y = value["y"];
  const scale = value["scale"];
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(scale)) return null;
  if (scale < MIN_SCALE || scale > MAX_SCALE) return null;
  return { x, y, scale };
}

function readPositions(value: unknown): Layout {
  const layout: Record<Path, Point> = {};
  if (!isRecord(value)) return layout;
  for (const [path, position] of Object.entries(value)) {
    if (!isPath(path)) continue;
    const point = readPoint(position);
    if (point !== null) layout[path] = point;
  }
  return layout;
}

/** Node appearances; a field of the wrong kind is dropped, and an entry left with none. */
function readAppearances(value: unknown): Appearances {
  const appearances: Record<Path, NodeAppearance> = {};
  if (!isRecord(value)) return appearances;
  for (const [path, stored] of Object.entries(value)) {
    if (!isPath(path) || !isRecord(stored)) continue;
    const colour = stored["colour"];
    const shape = stored["shape"];
    const appearance: NodeAppearance = {
      ...(typeof colour === "string" && colour !== "" ? { colour } : {}),
      ...(isNodeShape(shape) ? { shape } : {}),
    };
    if (Object.keys(appearance).length > 0) appearances[path] = appearance;
  }
  return appearances;
}

function readPoint(value: unknown): Point | null {
  if (!isRecord(value)) return null;
  const x = value["x"];
  const y = value["y"];
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return null;
  return { x, y };
}

function readRect(value: unknown): Rect | null {
  const point = readPoint(value);
  if (point === null || !isRecord(value)) return null;
  const width = value["width"];
  const height = value["height"];
  if (!isFiniteNumber(width) || !isFiniteNumber(height) || width < 0 || height < 0) return null;
  return { x: point.x, y: point.y, width, height };
}

function readBoxesAndNotes(value: unknown): BoxesAndNotes {
  const data: Record<Path, NetworkBoxesAndNotes> = {};
  if (!isRecord(value)) return data;
  for (const [network, stored] of Object.entries(value)) {
    if (!isPath(network) || !isRecord(stored)) continue;
    const items = readNetworkItems(stored);
    const empty =
      Object.keys(items.boxes).length === 0 && Object.keys(items.notes).length === 0 && Object.keys(items.members).length === 0;
    if (!empty) data[network] = items;
  }
  return data;
}

function readNetworkItems(value: Readonly<Record<string, unknown>>): NetworkBoxesAndNotes {
  const boxes: Record<string, NetworkBox> = {};
  const storedBoxes = value["boxes"];
  if (isRecord(storedBoxes)) {
    for (const [id, stored] of Object.entries(storedBoxes)) {
      const box = readBox(stored);
      if (box !== null) boxes[id] = box;
    }
  }
  const notes: Record<string, StickyNote> = {};
  const storedNotes = value["notes"];
  if (isRecord(storedNotes)) {
    for (const [id, stored] of Object.entries(storedNotes)) {
      const note = readNote(stored, boxes);
      if (note !== null) notes[id] = note;
    }
  }
  const members: Record<Path, string> = {};
  const storedMembers = value["members"];
  if (isRecord(storedMembers)) {
    for (const [path, box] of Object.entries(storedMembers)) {
      if (isPath(path) && typeof box === "string" && boxes[box] !== undefined) members[path] = box;
    }
  }
  return { boxes, notes, members };
}

function readBox(value: unknown): NetworkBox | null {
  if (!isRecord(value)) return null;
  const rect = readRect(value["rect"]);
  const title = value["title"];
  const colour = value["colour"];
  const collapsed = value["collapsed"];
  if (rect === null || typeof title !== "string" || typeof colour !== "string") return null;
  return { rect, title, colour, collapsed: collapsed === true };
}

function readNote(value: unknown, boxes: Readonly<Record<string, NetworkBox>>): StickyNote | null {
  if (!isRecord(value)) return null;
  const rect = readRect(value["rect"]);
  const text = value["text"];
  const colour = value["colour"];
  const collapsed = value["collapsed"];
  const box = value["box"];
  if (rect === null || typeof text !== "string" || typeof colour !== "string") return null;
  const inBox = typeof box === "string" && boxes[box] !== undefined ? box : null;
  return { rect, text, colour, collapsed: collapsed === true, box: inBox };
}

function copyRect(rect: Rect): Rect {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

function sortedKeys(record: Readonly<Record<string, unknown>>): string[] {
  return Object.keys(record).sort();
}

function isPath(value: unknown): value is Path {
  return typeof value === "string" && value.startsWith("/");
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
