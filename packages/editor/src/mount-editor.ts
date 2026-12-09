import { createStore, type Graph, type NodeTypeRegistry, type Store } from "@lovely-nodes/core";
import type { EditorData } from "./editor-section.js";
import { createEditorStore, type EditorStore } from "./editor-store.js";
import type { Keymap } from "./keymap.js";
import type { NodeIcon } from "./node-icon.js";
import type { NodeTool } from "./node-tool.js";
import { mountNetworkView } from "./network-view.js";
import { mountParmPanel, type ChooseFile, type EvaluateParm } from "./parm-panel.js";
import type { ParmMenuItems } from "./parm-menu.js";
import type { ParmPressListener } from "./parm-press.js";
import type { RefusalListener } from "./refusal.js";
import type { ShakeOptions } from "./shake.js";

/** The graph the editor starts from: a graph (a new core store is made for it) or core's store itself. */
export type EditorGraphSource =
  | { readonly graph: Graph; readonly store?: undefined }
  | { readonly store: Store; readonly graph?: undefined };

export type MountEditorOptions = EditorGraphSource & {
  /** The element the network view fills. */
  readonly network: HTMLElement;
  /** The element the Parameter panel fills. */
  readonly parms: HTMLElement;
  readonly types: NodeTypeRegistry;
  /** Editor data to start from (e.g. a loaded scene file); see `createEditorStore`. */
  readonly data?: EditorData | undefined;
  /** Key bindings that replace the defaults of the actions they name; see `mountNetworkView`. */
  readonly keymap?: Keymap | undefined;
  /** Tooltips over the flag strips of the network view; on unless false. */
  readonly flagTooltips?: boolean | undefined;
  /** The swatches of the node colour palette; see `mountNetworkView`. */
  readonly nodeColours?: readonly string[] | undefined;
  /** The host's picture for a node type's `icon` id, in the boxes and the Tab menu; see `mountNetworkView`. */
  readonly nodeIcon?: NodeIcon | undefined;
  /** When dragging nodes counts as a shake; see `createEditorStore`. */
  readonly shake?: Partial<ShakeOptions> | undefined;
  /** Called for every transaction core refused; see `createEditorStore`. Without it refusals go to the console. */
  readonly onRefused?: RefusalListener | undefined;
  /** Called for every press of a button parm; see `createEditorStore`. */
  readonly onParmPress?: ParmPressListener | undefined;
  /** The host's choices for a string parm with a `menu`, asked for when its menu opens; see `mountParmPanel`. */
  readonly parmMenuItems?: ParmMenuItems | undefined;
  /** Node tools listed in the Tab menu beside the node types; see `createEditorStore`. */
  readonly tools?: readonly NodeTool[] | undefined;
  /** The host's value of a parm's expression, kept when Delete Expression replaces it; see `mountParmPanel`. */
  readonly evaluateParm?: EvaluateParm | undefined;
  /** The host's file chooser for a string parm with a `file` hint, asked when its browse button is pressed; see `mountParmPanel`. */
  readonly chooseFile?: ChooseFile | undefined;
};

export type MountedEditor = {
  /** Core's store: the one given, or the one made for `graph`. */
  readonly store: Store;
  readonly editorStore: EditorStore;
  /** Removes both screens and stops the editor store; core's store stays. */
  readonly destroy: () => void;
};

/**
 * The editor in one call (ADR 0019, "Public API"): core's store (made from
 * `graph` unless `store` is given), the editor store beside it, the network
 * view and the Parameter panel over it. No logic of its own: each building
 * block (`createEditorStore`, `mountNetworkView`, `mountParmPanel`) can be
 * used alone instead.
 */
export function mountEditor(options: MountEditorOptions): MountedEditor {
  const { types } = options;
  const store = options.store ?? createStore({ graph: options.graph, types });
  const editorStore = createEditorStore({
    store,
    types,
    data: options.data,
    shake: options.shake,
    onRefused: options.onRefused,
    onParmPress: options.onParmPress,
    tools: options.tools,
  });
  const view = mountNetworkView({ element: options.network, editorStore, keymap: options.keymap, flagTooltips: options.flagTooltips, nodeIcon: options.nodeIcon, nodeColours: options.nodeColours });
  const panel = mountParmPanel({ element: options.parms, editorStore, parmMenuItems: options.parmMenuItems, evaluateParm: options.evaluateParm, chooseFile: options.chooseFile });
  return {
    store,
    editorStore,
    destroy() {
      panel.destroy();
      view.destroy();
      editorStore.destroy();
    },
  };
}
