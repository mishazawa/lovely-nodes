// The scene as text: what Save writes, what Open and the autosave read (ADR 0012).
// A scene file is lovely-nodes' (`saveSceneFile`): the graph in core's format plus
// the editor's section (layout, boxes, the current network). The stash is not part
// of it, as a Houdini .hip does not hold its caches. Pure; the page edge is main.ts.
import type { Graph, LoadError, NodeTypeRegistry } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA, loadSceneFile, saveSceneFile, type EditorData, type EditorSectionError } from "@lovely-nodes/editor";

/** Something the app tells the user about a scene, shown in the problems panel. */
export type SceneNotice = {
  readonly severity: "error" | "warning";
  readonly text: string;
};

/** A scene read from text: what to show, and what went wrong on the way. */
export type OpenedScene =
  | { readonly ok: true; readonly graph: Graph; readonly editor: EditorData; readonly notices: readonly SceneNotice[] }
  | { readonly ok: false; readonly notices: readonly SceneNotice[] };

/** The text of a scene file for `graph` and the editor's data. */
export function sceneText(graph: Graph, editor: EditorData): string {
  return JSON.stringify(saveSceneFile(graph, editor), null, 1);
}

/**
 * Reads a scene file, or a bare graph in core's format. A graph core refuses opens
 * nothing; an editor section it cannot read (a newer version) still opens the graph,
 * laid out anew, with a warning.
 */
export function openScene(text: string, types: NodeTypeRegistry): OpenedScene {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, notices: [{ severity: "error", text: "The file is not a scene: it is not JSON." }] };
  }
  const result = loadSceneFile(json, types);
  if (result.ok) return { ok: true, graph: result.graph, editor: result.editor, notices: [] };
  if (result.failed === "editor") {
    const text = `The node layout could not be read (${describeEditorSectionError(result.error)}); nodes were laid out anew.`;
    return { ok: true, graph: result.graph, editor: result.editor, notices: [{ severity: "warning", text }] };
  }
  return {
    ok: false,
    notices: result.errors.map((error) => ({ severity: "error", text: `The scene could not be opened: ${describeLoadError(error)}.` })),
  };
}

/** The scene to start the page with: the autosaved one when it opens, else `fallback`. */
export function startingScene(saved: string | null, types: NodeTypeRegistry, fallback: () => Graph): OpenedScene & { readonly ok: true } {
  if (saved !== null) {
    const opened = openScene(saved, types);
    if (opened.ok) return opened;
    const notices: SceneNotice[] = [
      { severity: "warning", text: "The autosaved scene could not be restored; a new scene was started." },
      ...opened.notices,
    ];
    return { ok: true, graph: fallback(), editor: EMPTY_EDITOR_DATA, notices };
  }
  return { ok: true, graph: fallback(), editor: EMPTY_EDITOR_DATA, notices: [] };
}

/** A file name for a scene: the name it was opened under, else `untitled`. */
export function sceneFileName(openedName: string | undefined): string {
  if (openedName === undefined || openedName.trim() === "") return "untitled.123dini.json";
  return openedName.endsWith(".json") ? openedName : `${openedName}.123dini.json`;
}

export function describeLoadError(error: LoadError): string {
  switch (error.type) {
    case "not-json":
      return "it is not JSON";
    case "wrong-format":
      return "it is not a lovely-nodes graph";
    case "unknown-version":
      return "its format version is unknown";
    case "newer-version":
      return `it was saved by a newer version (format ${error.version})`;
    case "malformed":
      return `${error.at} should be ${error.expected}`;
    case "bad-path":
      return `bad node path ${error.path}`;
    case "missing-parent":
      return `${error.path} has no parent ${error.parent}`;
    case "duplicate-input-wire":
      return `two wires go into input ${error.to.input} of ${error.to.node}`;
    case "multi-input-gap":
      return `input ${error.input} of ${error.node} is missing a wire`;
    case "missing-wire-node":
      return `a wire's ${error.end} node ${error.node} does not exist`;
  }
}

function describeEditorSectionError(error: EditorSectionError): string {
  switch (error.type) {
    case "not-an-object":
      return "it is not an object";
    case "unknown-version":
      return "its version is unknown";
    case "newer-version":
      return `it was saved by a newer version (${error.version})`;
  }
}
