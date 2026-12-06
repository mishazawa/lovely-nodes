import { isSubnet, type Command, type Graph, type Path } from "@lovely-nodes/core";
import { nodesIn } from "./auto-layout.js";
import { deleteSelectionCommands } from "./delete-selection.js";
import type { KeymapAction } from "./keymap.js";
import type { Selection } from "./scene.js";
import { selectNodes } from "./selection.js";

export type KeyAction =
  | { readonly kind: "transaction"; readonly commands: readonly Command[] }
  | { readonly kind: "select"; readonly selection: Selection }
  | { readonly kind: "undo" }
  | { readonly kind: "redo" }
  | { readonly kind: "tab-menu" }
  /** Make the subnet at `path` the current network. */
  | { readonly kind: "enter"; readonly path: Path }
  /** Go up to the parent network. */
  | { readonly kind: "up" }
  /** Put the selected nodes on the clipboard. */
  | { readonly kind: "copy" }
  /** Put the selected nodes on the clipboard, then dispatch `commands` (their delete) as one entry. */
  | { readonly kind: "cut"; readonly commands: readonly Command[] }
  /** Paste the clipboard into `network` under the cursor. */
  | { readonly kind: "paste" }
  /** Collapse the selected nodes into a new subnet. */
  | { readonly kind: "collapse" };

/**
 * What the view should do for a keymap action (see `matchKey`), or null for
 * actions this leaves to others (boxes and notes, frame, cancel, hold keys) or
 * that do nothing now.
 * - `delete` removes the selection as one transaction
 *   (`deleteSelectionCommands`: an unbroken chain is bridged).
 * - `undo` / `redo`.
 * - `selectAll` selects every node of `network`, keeping the current node.
 * - `tabMenu` opens the Tab menu.
 * - `enter` enters the current node when it is a subnet; `up` goes up a network.
 * - `copy` copies the selected nodes; `cut` copies them and deletes them as
 *   `delete` does; `paste` pastes. Copy and cut need selected nodes (a selected
 *   wire alone is not copied); the view does the clipboard work.
 * - `collapse` collapses the selection into a subnet.
 */
export function keyAction(action: KeymapAction | null, selection: Selection, graph: Graph, network: Path): KeyAction | null {
  switch (action) {
    case "undo":
      return { kind: "undo" };
    case "redo":
      return { kind: "redo" };
    case "selectAll":
      return { kind: "select", selection: selectNodes(nodesIn(graph, network), selection.current) };
    case "tabMenu":
      return { kind: "tab-menu" };
    case "collapse":
      return { kind: "collapse" };
    case "up":
      return { kind: "up" };
    case "enter": {
      const selected = selection.current;
      return selected !== null && isSubnet(graph.nodes[selected]) ? { kind: "enter", path: selected } : null;
    }
    case "copy":
    case "cut":
    case "paste":
      return clipboardAction(action, selection, graph);
    case "delete": {
      const commands = deleteSelectionCommands(graph, selection);
      return commands === null ? null : { kind: "transaction", commands };
    }
    default:
      return null;
  }
}

function clipboardAction(key: "copy" | "cut" | "paste", selection: Selection, graph: Graph): KeyAction | null {
  if (key === "paste") return { kind: "paste" };
  if (!selection.nodes.some((path) => graph.nodes[path] !== undefined)) return null;
  if (key === "copy") return { kind: "copy" };
  const commands = deleteSelectionCommands(graph, selection);
  return commands === null ? null : { kind: "cut", commands };
}
