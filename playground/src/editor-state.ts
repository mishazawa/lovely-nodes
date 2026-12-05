import type { Graph, Path } from "@lovely-nodes/core";
import { MAX_SCALE, MIN_SCALE, type Layout, type Point, type View } from "@lovely-nodes/editor";

/**
 * The editor state the playground keeps next to the graph: node positions keyed
 * by path and the network view's translate/scale. It is UI data, so it never
 * goes into the graph JSON (ADR 0003).
 */
export type EditorState = {
  readonly layout: Layout;
  /** `null` when there is no usable view: the network view frames everything on mount. */
  readonly view: View | null;
};

export const EDITOR_STATE_FORMAT = "lovely-nodes-playground-editor";
export const EDITOR_STATE_VERSION = 1;

/** The stored document: a marker, a version, the view and the positions. */
export type EditorStateDocument = {
  readonly format: typeof EDITOR_STATE_FORMAT;
  readonly version: typeof EDITOR_STATE_VERSION;
  readonly view: View | null;
  readonly positions: Readonly<Record<Path, Point>>;
};

/**
 * The document to store. Positions of nodes no longer in the graph are dropped:
 * the editor keeps them for undo, but undo history does not survive a reload.
 */
export function saveEditorState(state: EditorState, graph: Graph): EditorStateDocument {
  const positions: Record<Path, Point> = {};
  for (const path of Object.keys(state.layout).sort()) {
    const position = state.layout[path];
    if (position === undefined || graph.nodes[path] === undefined) continue;
    positions[path] = { x: position.x, y: position.y };
  }
  return { format: EDITOR_STATE_FORMAT, version: EDITOR_STATE_VERSION, view: state.view, positions };
}

/**
 * Narrows a stored value (parsed JSON or its text) back to editor state.
 * Returns `null` for anything that is not an editor-state document. Inside a
 * document, a broken position is dropped (auto-layout places that node) and a
 * broken view becomes `null` (the view frames the network).
 */
export function loadEditorState(stored: unknown): EditorState | null {
  const value = typeof stored === "string" ? parseJson(stored) : stored;
  if (!isRecord(value)) return null;
  if (value["format"] !== EDITOR_STATE_FORMAT || value["version"] !== EDITOR_STATE_VERSION) return null;
  return { layout: readPositions(value["positions"]), view: readView(value["view"]) };
}

function readPositions(value: unknown): Layout {
  const layout: Record<Path, Point> = {};
  if (!isRecord(value)) return layout;
  for (const [path, position] of Object.entries(value)) {
    if (!path.startsWith("/")) continue;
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

function readView(value: unknown): View | null {
  if (!isRecord(value)) return null;
  const network = value["network"];
  const x = value["x"];
  const y = value["y"];
  const scale = value["scale"];
  if (typeof network !== "string" || !network.startsWith("/")) return null;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(scale)) return null;
  if (scale < MIN_SCALE || scale > MAX_SCALE) return null;
  return { network, x, y, scale };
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
