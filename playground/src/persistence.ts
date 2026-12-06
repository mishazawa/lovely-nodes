import { loadGraph, saveGraph, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import { isNetwork, nearestNetwork, type ViewTransform } from "@lovely-nodes/editor";
import { FRESH_EDITOR_STATE, loadEditorState, saveEditorState, type EditorState } from "./editor-state.js";
import { describeLoadErrors } from "./describe.js";

/** The two `localStorage` keys: the graph (format v1 JSON) and the editor state. */
export const GRAPH_KEY = "lovely-nodes:playground:graph";
export const EDITOR_STATE_KEY = "lovely-nodes:playground:editor";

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

/** Stores the graph and the editor state under their two keys; false if either write failed. */
export function persistSession(storage: KeyValueStorage | null, graph: Graph, editor: EditorState): boolean {
  const graphSaved = writeStored(storage, GRAPH_KEY, JSON.stringify(saveGraph(graph)));
  const editorSaved = writeStored(storage, EDITOR_STATE_KEY, JSON.stringify(saveEditorState(editor, graph)));
  return graphSaved && editorSaved;
}

export type RestoredSession = {
  readonly graph: Graph;
  readonly editor: EditorState;
  /** Set when a stored graph was there but could not be loaded. */
  readonly notice: string | null;
};

/**
 * Restores the last session. With no stored graph, or one that no longer loads,
 * the graph comes from `fallback` and stored positions are ignored. A current
 * network that is not in the graph becomes its nearest existing ancestor, and
 * views of networks not in the graph are dropped.
 */
export function restoreSession(
  storage: KeyValueStorage | null,
  types: NodeTypeRegistry,
  fallback: () => Graph,
): RestoredSession {
  const fresh = FRESH_EDITOR_STATE;
  const storedGraph = readStored(storage, GRAPH_KEY);
  if (storedGraph === null) return { graph: fallback(), editor: fresh, notice: null };

  const loaded = loadGraph(storedGraph, types);
  if (!loaded.ok) {
    return {
      graph: fallback(),
      editor: fresh,
      notice: `Stored graph could not be loaded (${describeLoadErrors(loaded.errors)}); started from the sample.`,
    };
  }

  const editor = loadEditorState(readStored(storage, EDITOR_STATE_KEY)) ?? fresh;
  const views: Record<Path, ViewTransform> = {};
  for (const [network, view] of Object.entries(editor.navigation.views)) {
    if (isNetwork(loaded.graph, network)) views[network] = view;
  }
  const network = nearestNetwork(loaded.graph, editor.navigation.network);
  return { graph: loaded.graph, editor: { layout: editor.layout, navigation: { network, views } }, notice: null };
}
