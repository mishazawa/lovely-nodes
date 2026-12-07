import type { Graph, NodeTypeRegistry, StoreEvent } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA, loadSceneFile, saveSceneFile, type EditorData, type EditorEvent } from "@lovely-nodes/editor";
import { describeSceneLoadFailure } from "./describe.js";

/** The `localStorage` key holding the session as one scene file `{ graph, editor }` (ADR 0015). */
export const SCENE_KEY = "lovely-nodes:playground:scene";
/**
 * The two keys used before the scene file: the graph (format v1 JSON) and the
 * playground's editor state (editor section versions 1 and 2). Read only when
 * there is no stored scene, so an older session still restores.
 */
export const LEGACY_GRAPH_KEY = "lovely-nodes:playground:graph";
export const LEGACY_EDITOR_KEY = "lovely-nodes:playground:editor";

/** The part of `Storage` the playground uses, so tests can pass a plain object. */
export type KeyValueStorage = {
  readonly getItem: (key: string) => string | null;
  readonly setItem: (key: string, value: string) => void;
};

/**
 * Reads a key, or `null` when it is missing or storage is unavailable
 * (private mode, disabled storage, a sandboxed frame).
 */
export function readStored(storage: KeyValueStorage | null, key: string): string | null {
  if (storage === null) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes a key; returns false when storage refused (unavailable, or over quota). */
export function writeStored(storage: KeyValueStorage | null, key: string, value: string): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether an editor store notification with these events changes what the
 * session stores: any graph change, and the editor data (`layout:changed`,
 * `boxes:changed`, `network:changed`, `view:changed`). A change of only the
 * selection or of what is open over the network is not saved.
 */
export function asksForSave(events: readonly (StoreEvent | EditorEvent)[]): boolean {
  return events.some((event) => event.type !== "selection:changed" && event.type !== "overlay:changed");
}

/** The scene file text the Save button downloads and storage keeps. */
export function sceneFileText(graph: Graph, editor: EditorData): string {
  return `${JSON.stringify(saveSceneFile(graph, editor), null, 2)}\n`;
}

/** Stores the session as one scene file; false if the write failed. */
export function persistSession(storage: KeyValueStorage | null, graph: Graph, editor: EditorData): boolean {
  return writeStored(storage, SCENE_KEY, JSON.stringify(saveSceneFile(graph, editor)));
}

export type RestoredSession = {
  readonly graph: Graph;
  readonly editor: EditorData;
  /** Set when something stored could not be loaded. */
  readonly notice: string | null;
};

/**
 * Restores the last session from the stored scene file, or from the two legacy
 * keys when there is none. With nothing stored, or a graph that no longer loads,
 * the graph comes from `fallback` with fresh editor data. An editor section that
 * cannot be read keeps the graph, auto-laid out, with a notice.
 */
export function restoreSession(
  storage: KeyValueStorage | null,
  types: NodeTypeRegistry,
  fallback: () => Graph,
): RestoredSession {
  const stored = storedScene(storage);
  if (stored === null) return { graph: fallback(), editor: EMPTY_EDITOR_DATA, notice: null };

  const loaded = loadSceneFile(stored, types);
  if (loaded.ok) return { graph: loaded.graph, editor: loaded.editor, notice: null };
  const reason = describeSceneLoadFailure(loaded);
  if (loaded.failed === "editor") {
    return { graph: loaded.graph, editor: loaded.editor, notice: `Stored editor data ignored (${reason}); nodes laid out again.` };
  }
  return { graph: fallback(), editor: EMPTY_EDITOR_DATA, notice: `Stored graph could not be loaded (${reason}); started from the sample.` };
}

/**
 * The stored scene: the scene key's text, or a scene assembled from the legacy
 * graph and editor keys. A legacy editor state that is not JSON is left out (the
 * graph is laid out afresh, as before the scene file).
 */
function storedScene(storage: KeyValueStorage | null): unknown {
  const scene = readStored(storage, SCENE_KEY);
  if (scene !== null) return scene;
  const graph = readStored(storage, LEGACY_GRAPH_KEY);
  if (graph === null) return null;
  const parsedGraph = parseJson(graph);
  if (parsedGraph === undefined) return graph;
  const editor = parseJson(readStored(storage, LEGACY_EDITOR_KEY) ?? "");
  return editor === undefined ? { graph: parsedGraph } : { graph: parsedGraph, editor };
}

/** The parsed value, or `undefined` when `text` is not JSON. */
function parseJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}
