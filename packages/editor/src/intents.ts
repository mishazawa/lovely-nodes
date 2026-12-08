import type { Command, FlagName, NodeShape, NodeTypeRef, OutputRef, Path } from "@lovely-nodes/core";
import type { ToggledFlag } from "./flag-selection.js";
import type { Fragment } from "./fragment.js";
import type { TextEditorTarget } from "./editor-state.js";
import type { Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import type { ViewportSize } from "./view.js";

/**
 * What the user or an agent asks the editor to do in one step, as plain data
 * (ADR 0019, "Intents"): `editorStore.dispatch(intent)`. The one-shot
 * intents, and the pointer intents that start, step, complete or cancel the
 * gesture the editor store runs (`PointerIntent`, the Parameter panel's
 * `ParmDragIntent`, `gesture/cancel`).
 *
 * `point` fields are in network coordinates (the same as node positions);
 * sizes and pan distances in screen pixels say so.
 */
export type Intent =
  | PointerIntent
  | ParmDragIntent
  /** Drops the running gesture: the graph goes back, then what it changed; no history entry. Nothing without a gesture. */
  | { readonly type: "gesture/cancel" }
  // Selection, clipboard, creation
  /** Selects every node of the current network, keeping the current node. */
  | { readonly type: "selection/all" }
  /** Deletes the selected box or note, else the selected nodes (an unbroken chain is bridged) or wire. */
  | { readonly type: "selection/delete" }
  /** Copies the selected nodes beside themselves and selects the copies. */
  | { readonly type: "selection/duplicate" }
  /** Collapses the selected nodes into a new subnet, which becomes the selection. */
  | { readonly type: "selection/collapse" }
  /** Toggles `flag` (bypass, template or lock) on the selected nodes (Q, Shift+W): on all of them unless every one has it, then off. Dots are left out. */
  | { readonly type: "selection/toggle-flag"; readonly flag: ToggledFlag }
  /** Puts the display flag on the selected node; nothing unless exactly one node is selected. */
  | { readonly type: "selection/display" }
  /** Moves the template flag to the selected node (off its siblings; off it when only it has it); nothing unless exactly one node is selected. */
  | { readonly type: "selection/template" }
  /**
   * Gives every selected node the colour `colour` (a CSS colour), or takes its
   * own colour away for null, so it shows its type's (ADR 0033). Editor data:
   * one history entry, no graph change; closes the colour palette. Nothing
   * when no selected node changes.
   */
  | { readonly type: "selection/colour"; readonly colour: string | null }
  /**
   * Gives every selected node but dots the shape `shape` (ADR 0034), or takes
   * their own shape away (back to the type's) for null, in one history entry;
   * closes the shape palette.
   */
  | { readonly type: "selection/shape"; readonly shape: NodeShape | null }
  /** Selects exactly `nodes` (paths in the current network; the last is current). Refused when one is missing or elsewhere. */
  | { readonly type: "selection/set"; readonly nodes: readonly Path[] }
  /** Pastes `fragment` into the current network, centred on `at`, and selects it. */
  | { readonly type: "fragment/paste"; readonly fragment: Fragment; readonly at: Point }
  /**
   * Creates a node of `nodeType` under `at`, wired from `from` (an output of
   * the current network) when given, else to the selected node or inserted
   * into the selected wire.
   */
  | { readonly type: "node/add"; readonly nodeType: NodeTypeRef; readonly at: Point; readonly from?: OutputRef }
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
  /**
   * Presses the button parm `parm` of the node at `path` (ADR 0026): the editor
   * store tells the host (`onParmPress`). No graph change, no history entry, no
   * notification; refused while a gesture runs or when there is no such button.
   */
  | { readonly type: "parm/press"; readonly path: Path; readonly parm: string }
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
  /**
   * Lays the selected nodes out afresh in layers along their wires (Houdini's
   * L), or every node of the current network when none is selected; the
   * top-left corner stays. Nodes join or leave boxes as on a drop. One history
   * entry; none when they already sit so.
   */
  | { readonly type: "layout/arrange" }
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
  /**
   * Opens the Tab menu at `at` (the pointer, or the middle of the view). With
   * `from` (an output of the current network, the start of a dragged wire),
   * the menu offers what that output can feed and its pick is wired from it.
   */
  | { readonly type: "overlay/tab-menu"; readonly at: Point; readonly from?: OutputRef }
  /**
   * Opens the context menu of the node at `path` (in the current network) at
   * `at`. An unselected node becomes the only selected node; a selected one
   * keeps the selection and becomes current.
   */
  | { readonly type: "overlay/node-menu"; readonly path: Path; readonly at: Point }
  /** Opens the node colour palette at `at` (Houdini's C, ADR 0033); a pick is `selection/colour`. Refused with no node selected. */
  | { readonly type: "overlay/colour-palette"; readonly at: Point }
  /** Opens the node shape palette at `at` (Houdini's Shift+Z, ADR 0034); a pick is `selection/shape`. Refused with no node selected. */
  | { readonly type: "overlay/shape-palette"; readonly at: Point }
  /** Opens the in-place text editor of a node's name, or of a box title or a note, of the current network. */
  | { readonly type: "overlay/text-editor"; readonly target: TextEditorTarget }
  /** Closes what is open over the network. */
  | { readonly type: "overlay/close" };

export type IntentType = Intent["type"];

/** The modifier keys of a pointer intent. `cmd` is Cmd on macOS; Ctrl stands in for it elsewhere. */
export type PointerModifiers = {
  readonly shift: boolean;
  readonly alt: boolean;
  readonly cmd: boolean;
};

/**
 * The held key a press reads (ADR 0019, "Pointer"): with the knife or the
 * wire-stroke key down, a press starts that stroke wherever it lands. The DOM
 * knows the key is down; the step does not.
 */
export type PointerMode = "knife" | "wire-stroke";

/**
 * The primary button, as plain data (ADR 0019, "Pointer"). What is under the
 * point is decided by the step from the scene. The middle button and
 * Space+drag never come here: the view turns them into `view/pan`.
 */
export type PointerIntent =
  /**
   * The press: starts a gesture (a move, an Alt+drag duplicate, a wire, a
   * selection box, a box or note move or resize, a knife or wire stroke, an
   * Alt+click dot), or is one-shot on a click target (a flag, a box's toggle
   * or swatch, a wire, Cmd on a node). Refused while a gesture runs.
   */
  | { readonly type: "pointer/down"; readonly point: Point; readonly modifiers: PointerModifiers; readonly mode?: PointerMode }
  /**
   * A step of the running gesture; nothing without one. `time` (ms, e.g. the
   * event's `timeStamp`) feeds the shake detector of a node move; without it
   * no shake is detected.
   */
  | { readonly type: "pointer/move"; readonly point: Point; readonly modifiers: PointerModifiers; readonly time?: number }
  /** The release: completes the running gesture as one history entry; nothing without one. */
  | { readonly type: "pointer/up"; readonly point: Point; readonly modifiers: PointerModifiers }
  /**
   * The second press of a double-click (the view tells it from its presses):
   * enters the subnet under `point`, or opens the in-place text editor of the
   * box title or note there. Changes nothing elsewhere, and the view then
   * treats the press as a press.
   */
  | { readonly type: "pointer/double"; readonly point: Point }
  /** A right-click: the node menu on a node, the Tab menu on empty space (dropping a selected wire), nothing elsewhere. */
  | { readonly type: "pointer/context"; readonly point: Point };

/**
 * The Parameter panel's slider and ladder (ADR 0019, "Parameter panel"): the
 * three phases of a gesture on one parm; Esc, a pointer cancel or the window
 * losing focus is `gesture/cancel`. Every step sets the parm at once (always
 * live); the release makes one history entry back to the value before the
 * start, and a cancel puts that value back with none.
 */
export type ParmDragIntent =
  /**
   * Starts a drag on `parm` of the node at `path`, or on several of its `parms` at
   * once (a ramp key's position and value, ADR 0042); refused while a gesture runs
   * or when there is no such parm.
   */
  | { readonly type: "parm/drag-start"; readonly path: Path; readonly parm: string }
  | { readonly type: "parm/drag-start"; readonly path: Path; readonly parms: readonly string[] }
  /**
   * Sets the dragged parm from `input`, the text of the value (an int is rounded
   * as in its field), or each dragged parm from its entry of `inputs`; nothing
   * without a parm drag.
   */
  | { readonly type: "parm/drag-step"; readonly input: string }
  | { readonly type: "parm/drag-step"; readonly inputs: readonly string[] }
  /** Completes the parm drag as one history entry (none when the value never changed); nothing without one. */
  | { readonly type: "parm/drag-end" };

/** The intents that only change the navigation; they are accepted while a gesture runs. */
export function isNavigationIntent(intent: Intent): boolean {
  return intent.type === "view/pan" || intent.type === "view/zoom" || intent.type === "view/frame";
}

/** The one-shot intents `intentStep` runs: every intent but the pointer and parm drag intents, `gesture/cancel` and `parm/press`. */
export type OneShotIntent = Exclude<
  Intent,
  PointerIntent | ParmDragIntent | { readonly type: "gesture/cancel" } | { readonly type: "parm/press" }
>;
