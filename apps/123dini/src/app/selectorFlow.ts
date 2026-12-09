// The selector wiring (ADR 0013, 0016): Delete or G over the viewport makes a Blast or a
// Group after the display node, and Enter starts the current node's selector. While one
// is on the viewport shows the node's input, cooked by the worker; Enter writes the picks
// into the node, Esc leaves it as it was or removes the node G or Delete made. The
// decisions are pure (selectionNode.ts, selector.ts); this holds the selector that is on.
import type { Graph, Path } from "@lovely-nodes/core";
import type { EditorStore } from "@lovely-nodes/editor";
import type { Geometry } from "../geometry/index.js";
import type { ComponentSelection, SelectionCommand, Viewport } from "../viewport/index.js";
import type { CookClient } from "./cookClient.js";
import { selectionNode } from "./selectionNode.js";
import { acceptSelector, cancelMadeNode, selectorStart, selectorTarget, type SelectorTarget } from "./selector.js";

/** How far below the display node a node made from a selection goes, in network units. */
const NODE_SPACING = 80;

export type SelectorFlowOptions = {
  readonly editorStore: EditorStore;
  readonly viewport: Viewport;
  readonly client: Pick<CookClient, "geometry">;
  /** The display node of the last cook. */
  readonly display: () => Path | undefined;
  /** The viewport now shows a selector's input, not the display geometry. */
  readonly onInputShown: () => void;
  /** The selector ended: cook the display geometry again, everything sent afresh. */
  readonly onEnded: () => void;
  readonly onFailed: (error: unknown) => void;
};

export type SelectorFlow = {
  /** Delete or G over the viewport. */
  makeSelectionNode(command: SelectionCommand, selection: ComponentSelection): void;
  /** Enter over the viewport with no selector on: start the current node's, if it has one. */
  enter(): void;
  /** The viewport ended the selector by Enter (accepted) or Esc. */
  end(accepted: boolean, picked: ComponentSelection): void;
  /** Whether a selector is on. */
  active(): boolean;
  /** After a cook: a selector whose node is gone ends. */
  dropIfGone(graph: Graph): void;
};

export function createSelectorFlow(options: SelectorFlowOptions): SelectorFlow {
  const { editorStore, viewport } = options;
  /**
   * The selector that is on: its node, the input geometry the viewport shows meanwhile,
   * and, when G or Delete made the node, the node that had the display flag.
   */
  let selecting: { readonly target: SelectorTarget; readonly geometry: Geometry; readonly madeAfter?: Path } | undefined;

  /** Shows the target's input in the viewport, once the worker has cooked it, and starts picking from what its pattern names now. */
  function start(target: SelectorTarget, madeAfter?: Path): void {
    const graph = editorStore.getGraph();
    options.client.geometry(graph, target.input).then((input) => {
      if (input.geometry === undefined || editorStore.getGraph().nodes[target.path] === undefined) return;
      selecting = madeAfter === undefined ? { target, geometry: input.geometry } : { target, geometry: input.geometry, madeAfter };
      viewport.show(input.geometry, input.buffers);
      options.onInputShown();
      viewport.startSelector(selectorStart(graph, target, input.geometry));
    }, options.onFailed);
  }

  return {
    // A Blast or a Group after the display node, placed under it and selected, its pattern
    // the picks so far; then its selector starts. Two history entries: the node, its place.
    makeSelectionNode(command, selection) {
      const display = options.display();
      if (display === undefined) return;
      const network = editorStore.getState().navigation.network;
      const made = selectionNode(editorStore.getGraph(), network, display, command, selection);
      const result = editorStore.dispatch({ type: "graph/edit", commands: made.commands });
      if (!result.ok) return;
      const at = editorStore.getData().layout[display];
      if (at !== undefined) editorStore.dispatch({ type: "layout/move", positions: { [made.path]: { x: at.x, y: at.y + NODE_SPACING } } });
      editorStore.dispatch({ type: "selection/set", nodes: [made.path] });
      const target = selectorTarget(editorStore.getGraph(), network, made.path, undefined);
      if (target !== undefined) start(target, display);
    },
    enter() {
      const state = editorStore.getState();
      const target = selectorTarget(editorStore.getGraph(), state.navigation.network, state.selection.current, options.display());
      if (target !== undefined) start(target);
    },
    end(accepted, picked) {
      const ended = selecting;
      selecting = undefined;
      options.onEnded();
      viewport.select({ type: picked.type, elements: [] });
      if (ended === undefined) return;
      const graph = editorStore.getGraph();
      if (accepted) {
        const commands = acceptSelector(graph, ended.target, picked);
        if (commands.length > 0) editorStore.dispatch({ type: "graph/edit", commands });
      } else if (ended.madeAfter !== undefined && graph.nodes[ended.madeAfter] !== undefined) {
        editorStore.dispatch({ type: "graph/edit", commands: cancelMadeNode(ended.target.path, ended.madeAfter) });
        editorStore.dispatch({ type: "selection/set", nodes: [ended.madeAfter] });
      }
    },
    active: () => selecting !== undefined,
    dropIfGone(graph) {
      if (selecting === undefined || graph.nodes[selecting.target.path] !== undefined) return;
      selecting = undefined;
      viewport.endSelector();
    },
  };
}
