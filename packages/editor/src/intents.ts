import type { Command, FlagName, NodeTypeRef, Path } from "@lovely-nodes/core";
import type { Fragment } from "./fragment.js";
import type { TextEditorTarget } from "./editor-state.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import type { ViewportSize } from "./view.js";

/**
 * What the user or an agent asks the editor to do in one step, as plain data
 * (ADR 0019, "Intents"): `editorStore.dispatch(intent)`. These are the
 * one-shot intents; the pointer gestures and the slider and ladder come with
 * the gesture in the editor store.
 *
 * `point` fields are in network coordinates (the same as node positions);
 * sizes and pan distances in screen pixels say so.
 */
export type Intent =
  // Selection, clipboard, creation
  /** Selects every node of the current network, keeping the current node. */
  | { readonly type: "selection/all" }
  /** Deletes the selected box or note, else the selected nodes (an unbroken chain is bridged) or wire. */
  | { readonly type: "selection/delete" }
  /** Copies the selected nodes beside themselves and selects the copies. */
  | { readonly type: "selection/duplicate" }
  /** Collapses the selected nodes into a new subnet, which becomes the selection. */
  | { readonly type: "selection/collapse" }
  /** Selects exactly `nodes` (paths in the current network; the last is current). Refused when one is missing or elsewhere. */
  | { readonly type: "selection/set"; readonly nodes: readonly Path[] }
  /** Pastes `fragment` into the current network, centred on `at`, and selects it. */
  | { readonly type: "fragment/paste"; readonly fragment: Fragment; readonly at: Point }
  /** Creates a node of `nodeType` under `at`, wired to the selected node or inserted into the selected wire. */
  | { readonly type: "node/add"; readonly nodeType: NodeTypeRef; readonly at: Point }
  /**
   * A network box around the selected nodes. `at` is where an empty box goes
   * when no node is selected (the pointer; the network's origin without it).
   */
  | { readonly type: "box/create"; readonly at?: Point }
  /** A sticky note at `at`, selected. */
  | { readonly type: "note/create"; readonly at: Point }
  /** Sets the title of the box, or the text of the note, `id` of the current network. */
  | { readonly type: "item/set-text"; readonly id: string; readonly text: string }
  // Parameter panel
  /** Sets `parm` of the node at `path` from what its field holds (text, a menu token or a toggle's state). */
  | { readonly type: "parm/edit"; readonly path: Path; readonly parm: string; readonly input: string | boolean }
  | { readonly type: "node/rename"; readonly path: Path; readonly name: string }
  | { readonly type: "flag/set"; readonly path: Path; readonly flag: FlagName; readonly value: boolean }
  /** Moves the multi-input wire at flat input `input` one place up (earlier) or down (later). */
  | { readonly type: "wire/reorder"; readonly path: Path; readonly input: number; readonly direction: "up" | "down" }
  /** Replaces the subnet at `path` with its children, which become the selection. */
  | { readonly type: "subnet/extract"; readonly path: Path }
  // Without a pointer
  /** Core commands as one transaction and one history entry. */
  | { readonly type: "graph/edit"; readonly commands: readonly Command[] }
  /** Moves nodes; they join or leave boxes as on the release of a drag. One history entry. */
  | { readonly type: "layout/move"; readonly positions: Layout }
  // Navigation
  /** Pans the current view by `by` screen pixels. */
  | { readonly type: "view/pan"; readonly by: Point }
  /** Zooms the current view by `factor`, keeping the network point `at` in place. */
  | { readonly type: "view/zoom"; readonly at: Point; readonly factor: number }
  /** Frames the current network's content in a view element of `size` screen pixels. */
  | { readonly type: "view/frame"; readonly size: ViewportSize }
  /** Makes the subnet at `path` the current network. */
  | { readonly type: "network/enter"; readonly path: Path }
  /** Goes up to the parent network, selecting the subnet left. */
  | { readonly type: "network/up" }
  /** Makes the network at `path` current, as the path bar does. */
  | { readonly type: "network/go"; readonly path: Path }
  // Overlays: at most one is open; opening one closes another. No history entry.
  /** Opens the Tab menu at `at` (the pointer, or the middle of the view). */
  | { readonly type: "overlay/tab-menu"; readonly at: Point }
  /**
   * Opens the context menu of the node at `path` (in the current network) at
   * `at`. An unselected node becomes the only selected node; a selected one
   * keeps the selection and becomes current.
   */
  | { readonly type: "overlay/node-menu"; readonly path: Path; readonly at: Point }
  /** Opens the in-place text editor of a node's name, or of a box title or a note, of the current network. */
  | { readonly type: "overlay/text-editor"; readonly target: TextEditorTarget }
  /** Closes what is open over the network. */
  | { readonly type: "overlay/close" };

export type IntentType = Intent["type"];
