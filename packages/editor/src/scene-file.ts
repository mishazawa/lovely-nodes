import { loadGraph, saveGraph, type Graph, type GraphDocument, type LoadError, type LoadResult, type NodeTypeRegistry } from "@lovely-nodes/core";
import {
  EMPTY_EDITOR_DATA,
  fitEditorData,
  parseEditorSection,
  saveEditorSection,
  type EditorData,
  type EditorSection,
  type EditorSectionError,
} from "./editor-section.js";

/**
 * A scene file (ADR 0015): `graph` is format v1 JSON exactly as core saves it,
 * `editor` is the editor's section with its own version. Core only reads `graph`.
 */
export type SceneFile = {
  readonly graph: GraphDocument;
  readonly editor: EditorSection;
};

/**
 * The outcome of loading a scene file or a bare graph.
 * - `ok`: the graph and the editor data, fitted to the graph. A bare graph (or a
 *   scene without `editor`) has empty editor data, so every node is auto-laid out.
 * - `graph` failure: core rejected the graph; nothing loaded.
 * - `editor` failure: the graph loaded but the editor section could not be read
 *   (e.g. a newer version); `graph` is kept and `editor` is empty, so a caller
 *   may still open the graph, laid out automatically.
 */
export type SceneLoadResult =
  | { readonly ok: true; readonly graph: Graph; readonly editor: EditorData }
  | { readonly ok: false; readonly failed: "graph"; readonly errors: readonly LoadError[] }
  | {
      readonly ok: false;
      readonly failed: "editor";
      readonly error: EditorSectionError;
      readonly graph: Graph;
      readonly editor: EditorData;
    };

/** The scene file for `graph` and the editor's data for it; the caller stringifies. */
export function saveSceneFile(graph: Graph, editor: EditorData): SceneFile {
  return { graph: saveGraph(graph), editor: saveEditorSection(editor, graph) };
}

/**
 * Reads a scene file or a bare format v1 graph: the parsed JSON value, or its
 * text. A JSON object with a `graph` key and no `format` key is a scene file;
 * anything else goes to core's `loadGraph` as a bare graph.
 */
export function loadSceneFile(json: unknown, types: NodeTypeRegistry): SceneLoadResult {
  const value = typeof json === "string" ? parseJson(json) : json;
  if (!isSceneFile(value)) return withoutEditor(loadGraph(json, types));

  const loaded = loadGraph(value["graph"], types);
  if (!loaded.ok) return { ok: false, failed: "graph", errors: loaded.errors };
  const editorValue = value["editor"];
  if (editorValue === undefined) return { ok: true, graph: loaded.graph, editor: EMPTY_EDITOR_DATA };

  const section = parseEditorSection(editorValue);
  if (!section.ok) return { ok: false, failed: "editor", error: section.error, graph: loaded.graph, editor: EMPTY_EDITOR_DATA };
  return { ok: true, graph: loaded.graph, editor: fitEditorData(section.data, loaded.graph) };
}

function withoutEditor(loaded: LoadResult): SceneLoadResult {
  if (!loaded.ok) return { ok: false, failed: "graph", errors: loaded.errors };
  return { ok: true, graph: loaded.graph, editor: EMPTY_EDITOR_DATA };
}

function isSceneFile(value: unknown): value is Readonly<Record<string, unknown>> {
  return isRecord(value) && "graph" in value && !("format" in value);
}

/** The parsed value, or `null` when `text` is not JSON (core then reports `not-json`). */
function parseJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
