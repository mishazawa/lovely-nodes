import { isDot, isSubnet, parentOf, type Command, type FlagName, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import { collapseSelection } from "./collapse-selection.js";
import { describePlanError } from "./describe-plan-error.js";
import { copyFragment } from "./fragment.js";
import type { Point } from "./geometry.js";
import { hitTest } from "./hit-test.js";
import { keyAction } from "./key-gestures.js";
import { keyLabel, type KeymapAction, type ResolvedKeymap } from "./keymap.js";
import type { Layout } from "./layout.js";
import { panelEditCommands } from "./parm-edit.js";
import type { Scene, Selection } from "./scene.js";
import { addNodes, isSelected, selectNode } from "./selection.js";

/** What a right-click at a point opens (map "Editor gestures" → "Context menu"). */
export type ContextMenuPress =
  /** The node menu for `path`; `selection` is the selection to show while it is open. */
  | { readonly kind: "node-menu"; readonly path: Path; readonly selection: Selection }
  /**
   * The Tab menu, opened at `at` (network space); new nodes land there.
   * `selection` drops a selected wire (the click is on empty space, not on the
   * wire), so the menu creates rather than inserting into it; selected nodes stay.
   */
  | { readonly kind: "tab-menu"; readonly at: Point; readonly selection: Selection }
  /** Nothing (a wire, a network box, a sticky note); the browser's menu is still suppressed. */
  | { readonly kind: "none" };

/**
 * A right-click at `point` (network space). Pure: decides from the scene's hit
 * regions. A node's body, flags, ports and multi-input bar all count as the
 * node; empty space opens the Tab menu there; anything else does nothing.
 */
export function contextMenuPress(scene: Scene, selection: Selection, point: Point): ContextMenuPress {
  const hit = hitTest(scene, point);
  if (hit === null) {
    const kept = selection.wire === null ? selection : { ...selection, wire: null };
    return { kind: "tab-menu", at: point, selection: kept };
  }
  switch (hit.kind) {
    case "node":
    case "flag":
    case "multi-input":
    case "input":
    case "output":
      return { kind: "node-menu", path: hit.path, selection: contextMenuSelection(selection, hit.path) };
    case "wire":
    case "item":
      return { kind: "none" };
  }
}

/**
 * The selection a right-click on the node at `path` leaves: an unselected node
 * becomes the only selected node; a selected node keeps the selection and
 * becomes its current node.
 */
export function contextMenuSelection(selection: Selection, path: Path): Selection {
  return isSelected(selection, path) ? addNodes(selection, [path], path) : selectNode(path);
}

/** Which item: also its place in the menu. */
export type ContextMenuItemId =
  | "display"
  | "bypass"
  | "template"
  | "lock"
  | "rename"
  | "colour"
  | "shape"
  | "copy"
  | "cut"
  | "duplicate"
  | "delete"
  | "collapse"
  | "networkBox"
  | "layout"
  | "enter"
  | "extract";

/** The keymap actions a menu item runs exactly as its key does. */
export type ContextMenuKeyAction = Extract<KeymapAction, "copy" | "cut" | "delete" | "collapse" | "networkBox" | "layout" | "enter" | "colour" | "shape">;

/**
 * What picking an item does. Set actions act on the selection, node actions on
 * the clicked node.
 * - `key`: runs the keymap action, the very path its key takes;
 * - `transaction`: dispatches these commands as one entry (the flags, as
 *   clicking a flag strip does);
 * - `rename`: edits the node's name in place;
 * - `duplicate`: copies the selection and pastes it beside the originals
 *   (`duplicateSelection`), one entry;
 * - `extract`: replaces the subnet with its children (`extractContents`).
 */
export type ContextMenuAction =
  | { readonly kind: "key"; readonly action: ContextMenuKeyAction }
  | { readonly kind: "transaction"; readonly commands: readonly Command[] }
  | { readonly kind: "rename"; readonly path: Path }
  | { readonly kind: "duplicate" }
  | { readonly kind: "extract"; readonly path: Path };

export type ContextMenuItem = {
  readonly id: ContextMenuItemId;
  readonly label: string;
  /** The key bound to the item's action in the keymap (`"Cmd+C"`), or null when it has none. */
  readonly key: string | null;
  /** Unavailable items are greyed out and run nothing. */
  readonly enabled: boolean;
  /** For a flag: whether it is on now. Null for every other item. */
  readonly checked: boolean | null;
  /**
   * Why a greyed item is unavailable, when a planner said so (a refused
   * collapse): picking it shows this as the same transient note as its key.
   */
  readonly note: string | null;
  /** Items of one group sit together; the menu draws a separator between groups. */
  readonly group: "node" | "set" | "subnet";
  readonly action: ContextMenuAction;
};

export type ContextMenuInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  readonly layout: Layout;
  /** The node that was right-clicked. */
  readonly path: Path;
  /** The selection after the right-click (`contextMenuSelection`). */
  readonly selection: Selection;
  readonly keymap: ResolvedKeymap;
};

const FLAG_LABELS: { readonly [flag in FlagName]: string } = {
  display: "Display",
  bypass: "Bypass",
  template: "Template",
  lock: "Lock",
};

/**
 * The node context menu's items, in order: Display, Bypass, Template and Lock (not on a dot),
 * Rename…, Colour… and Shape… (not on a dot; the palettes, for the selection); Copy, Cut, Duplicate, Delete, Collapse into subnet, Network box
 * around selection, Layout (live for two selected nodes or more); and for a
 * subnet, Enter and Extract contents. Each shows its key from `keymap`. Empty
 * when the node is gone.
 */
export function contextMenuItems(input: ContextMenuInput): readonly ContextMenuItem[] {
  const { graph, types, layout, path, selection, keymap } = input;
  const node = graph.nodes[path];
  if (node === undefined) return [];
  const network = parentOf(path);
  const items: ContextMenuItem[] = [];

  if (!isDot(node)) {
    for (const flag of ["display", "bypass", "template", "lock"] as const) {
      const commands = panelEditCommands(graph, types, path, { kind: "flag", flag });
      items.push({
        id: flag,
        label: FLAG_LABELS[flag],
        key: null,
        enabled: commands !== null,
        checked: node.flags[flag] === true,
        note: null,
        group: "node",
        action: { kind: "transaction", commands: commands ?? [] },
      });
    }
  }
  items.push(plain("rename", "Rename…", "node", true, { kind: "rename", path }));
  items.push({
    id: "colour",
    label: "Colour…",
    key: keyLabel(keymap, "colour"),
    enabled: true,
    checked: null,
    note: null,
    group: "node",
    action: { kind: "key", action: "colour" },
  });
  if (!isDot(node)) {
    items.push({
      id: "shape",
      label: "Shape…",
      key: keyLabel(keymap, "shape"),
      enabled: true,
      checked: null,
      note: null,
      group: "node",
      action: { kind: "key", action: "shape" },
    });
  }

  items.push(keyItem("copy", "Copy", "set", input));
  items.push(keyItem("cut", "Cut", "set", input));
  const duplicable = copyFragment(graph, layout, network, selection.nodes) !== null;
  items.push(plain("duplicate", "Duplicate", "set", duplicable, { kind: "duplicate" }));
  items.push(keyItem("delete", "Delete", "set", input));
  const collapse = collapseSelection({ graph, types, selection, layout });
  items.push({
    ...keyItem("collapse", "Collapse into subnet", "set", input),
    enabled: collapse.ok,
    note: collapse.ok ? null : describePlanError(collapse.error),
  });
  items.push({
    id: "networkBox",
    label: "Network box around selection",
    key: keyLabel(keymap, "networkBox"),
    enabled: selection.nodes.length > 0,
    checked: null,
    note: null,
    group: "set",
    action: { kind: "key", action: "networkBox" },
  });
  items.push({
    id: "layout",
    label: "Layout",
    key: keyLabel(keymap, "layout"),
    enabled: selection.nodes.length > 1,
    checked: null,
    note: null,
    group: "set",
    action: { kind: "key", action: "layout" },
  });

  if (isSubnet(node)) {
    items.push(keyItem("enter", "Enter", "subnet", input));
    items.push(plain("extract", "Extract contents", "subnet", true, { kind: "extract", path }));
  }
  return items;
}

/** An item without a key. */
function plain(
  id: ContextMenuItemId,
  label: string,
  group: ContextMenuItem["group"],
  enabled: boolean,
  action: ContextMenuAction,
): ContextMenuItem {
  return { id, label, key: null, enabled, checked: null, note: null, group, action };
}

/** An item that runs a keymap action; available exactly when its key would do something. */
function keyItem(action: ContextMenuKeyAction, label: string, group: ContextMenuItem["group"], input: ContextMenuInput): ContextMenuItem {
  const { graph, selection, keymap, path } = input;
  const result = keyAction(action, selection, graph, parentOf(path));
  return {
    id: action,
    label,
    key: keyLabel(keymap, action),
    enabled: result !== null,
    checked: null,
    note: null,
    group,
    action: { kind: "key", action },
  };
}
