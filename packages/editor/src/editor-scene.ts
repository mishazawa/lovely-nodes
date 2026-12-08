import type { Graph, NodeTypeRegistry } from "@lovely-nodes/core";
import type { EditorProblem } from "./adapter-problem.js";
import { boxRect } from "./box-select.js";
import type { EditorState } from "./editor-state.js";
import type { Drag } from "./gesture.js";
import { currentView } from "./navigation-steps.js";
import { scene, type PreviousScene, type Scene, type SceneInput, type WireDraft } from "./scene.js";
import { graphWhileDragging } from "./shake-loose.js";

export type EditorSceneInput = {
  readonly state: EditorState;
  /** The drag of the running gesture, or null. */
  readonly drag: Drag | null;
  /** The store's graph. */
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  /** Usually `validate(graph, types)` and the host's problems; only marks, so hit regions are the same without them. */
  readonly problems: readonly EditorProblem[];
};

/**
 * The scene of the current network for an editor state and the drag under
 * way: what the network view draws and what the pointer steps hit-test.
 * A drag shaken loose shows its wires gone (and the chain healed) until
 * release; a wire, a selection box, a knife or wire stroke and an insert
 * target are drawn from the drag.
 */
export function editorScene(input: EditorSceneInput, previous: PreviousScene | null = null): Scene {
  return scene(editorSceneInput(input), previous);
}

/** The wire left hanging from its output to the Tab menu opened from it, drawn until a pick or close. */
function menuWire(state: EditorState): WireDraft | null {
  const overlay = state.overlay;
  if (overlay === null || overlay.type !== "tab-menu" || overlay.from === undefined) return null;
  return { from: overlay.from, detach: null, pointer: overlay.at };
}

/** What `editorScene` hands to `scene`: kept with the scene to be the `previous` of the next one. */
export function editorSceneInput(input: EditorSceneInput): SceneInput {
  const { state, drag, types, problems } = input;
  const graph = graphWhileDragging({ selection: state.selection, drag }, input.graph);
  return {
    graph,
    types,
    layout: state.layout,
    view: currentView(state),
    selection: state.selection,
    problems,
    wireDraft: drag?.kind === "wire" ? drag.draft : menuWire(state),
    box: drag?.kind === "box" ? boxRect(drag.origin, drag.pointer) : null,
    boxes: state.boxes,
    selectedItem: state.selectedItem,
    appearance: state.appearance,
    insertTarget: drag?.kind === "nodes" ? drag.insert : null,
    knife: drag?.kind === "knife" ? { stroke: drag.stroke, cut: drag.cut } : null,
    wireStroke: drag?.kind === "wireStroke" ? { stroke: drag.stroke, visited: drag.visited, wires: drag.wires } : null,
  };
}
