import { ROOT, type Graph, type Path } from "@lovely-nodes/core";
import {
  MAX_SCALE,
  MIN_SCALE,
  START_NAVIGATION,
  isNetwork,
  nearestNetwork,
  type Layout,
  type Navigation,
  type Point,
  type ViewTransform,
} from "@lovely-nodes/editor";

/**
 * The editor state the playground keeps next to the graph: node positions keyed
 * by path, the current network and the view translate/scale of every network
 * seen. It is UI data, so it never goes into the graph JSON (ADR 0003).
 */
export type EditorState = {
  readonly layout: Layout;
  /** A network without a stored view is framed when the network view shows it. */
  readonly navigation: Navigation;
};

export const FRESH_EDITOR_STATE: EditorState = { layout: {}, navigation: START_NAVIGATION };

export const EDITOR_STATE_FORMAT = "lovely-nodes-playground-editor";
/** 2 added the current network and per-network views; 1 (one view) still loads. */
export const EDITOR_STATE_VERSION = 2;

/** The stored document: a marker, a version, the navigation and the positions. */
export type EditorStateDocument = {
  readonly format: typeof EDITOR_STATE_FORMAT;
  readonly version: typeof EDITOR_STATE_VERSION;
  readonly network: Path;
  readonly views: Readonly<Record<Path, ViewTransform>>;
  readonly positions: Readonly<Record<Path, Point>>;
};

/**
 * The document to store. Positions of nodes and views of networks no longer in
 * the graph are dropped: the editor keeps them for undo, but undo history does
 * not survive a reload.
 */
export function saveEditorState(state: EditorState, graph: Graph): EditorStateDocument {
  const positions: Record<Path, Point> = {};
  for (const path of Object.keys(state.layout).sort()) {
    const position = state.layout[path];
    if (position === undefined || graph.nodes[path] === undefined) continue;
    positions[path] = { x: position.x, y: position.y };
  }
  const views: Record<Path, ViewTransform> = {};
  for (const network of Object.keys(state.navigation.views).sort()) {
    const view = state.navigation.views[network];
    if (view === undefined || !isNetwork(graph, network)) continue;
    views[network] = { x: view.x, y: view.y, scale: view.scale };
  }
  return {
    format: EDITOR_STATE_FORMAT,
    version: EDITOR_STATE_VERSION,
    network: nearestNetwork(graph, state.navigation.network),
    views,
    positions,
  };
}

/**
 * Narrows a stored value (parsed JSON or its text) back to editor state.
 * Returns `null` for anything that is not an editor-state document. Inside a
 * document, a broken position is dropped (auto-layout places that node), a
 * broken view is dropped (that network is framed) and a broken network becomes
 * the root. Version 1 held one view, of the network it names.
 */
export function loadEditorState(stored: unknown): EditorState | null {
  const value = typeof stored === "string" ? parseJson(stored) : stored;
  if (!isRecord(value) || value["format"] !== EDITOR_STATE_FORMAT) return null;
  const layout = readPositions(value["positions"]);
  if (value["version"] === 1) return { layout, navigation: readVersion1View(value["view"]) };
  if (value["version"] !== EDITOR_STATE_VERSION) return null;
  const network = value["network"];
  return {
    layout,
    navigation: { network: isPath(network) ? network : ROOT, views: readViews(value["views"]) },
  };
}

function readVersion1View(value: unknown): Navigation {
  if (!isRecord(value)) return START_NAVIGATION;
  const network = value["network"];
  const transform = readTransform(value);
  if (!isPath(network) || transform === null) return START_NAVIGATION;
  return { network, views: { [network]: transform } };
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

function readPoint(value: unknown): Point | null {
  if (!isRecord(value)) return null;
  const x = value["x"];
  const y = value["y"];
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return null;
  return { x, y };
}

function isPath(value: unknown): value is Path {
  return typeof value === "string" && value.startsWith("/");
}

function parseJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
