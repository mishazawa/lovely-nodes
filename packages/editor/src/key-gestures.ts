import { isSubnet, type Command, type Graph, type Path } from "@lovely-nodes/core";
import { nodesIn } from "./auto-layout.js";
import { deleteSelectionCommands } from "./delete-selection.js";
import type { Selection } from "./scene.js";
import { selectNodes } from "./selection.js";

/** The parts of a keyboard event the network view's keymap reads. */
export type KeyPress = {
  readonly key: string;
  readonly meta: boolean;
  readonly ctrl: boolean;
  readonly shift: boolean;
};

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
 * Maps a key press to what the view should do, or null for keys it leaves
 * alone. Cmd is `meta` on macOS; `ctrl` counts as Cmd too.
 * - Delete / Backspace removes the selection as one transaction
 *   (`deleteSelectionCommands`: an unbroken chain is bridged).
 * - Cmd+Z undoes, Cmd+Shift+Z redoes.
 * - Cmd+A selects every node of `network`, keeping the current node.
 * - Tab opens the Tab menu.
 * - **I** enters the current node when it is a subnet; **U** goes up a network.
 * - Cmd+C copies the selected nodes; Cmd+X copies them and deletes them as
 *   Delete does; Cmd+V pastes. Copy and cut need selected nodes (a selected
 *   wire alone is not copied); the view does the clipboard work.
 * - Shift+C collapses the selection into a subnet.
 */
export function keyAction(press: KeyPress, selection: Selection, graph: Graph, network: Path): KeyAction | null {
  const command = press.meta || press.ctrl;
  const key = press.key.toLowerCase();
  if (command && key === "z") return press.shift ? { kind: "redo" } : { kind: "undo" };
  if (command && key === "a" && !press.shift) return { kind: "select", selection: selectNodes(nodesIn(graph, network), selection.current) };
  if (press.key === "Tab" && !command && !press.shift) return { kind: "tab-menu" };
  if (!command && press.shift && key === "c") return { kind: "collapse" };
  if (!command && !press.shift) {
    if (key === "u") return { kind: "up" };
    if (key === "i") {
      const selected = selection.current;
      return selected !== null && isSubnet(graph.nodes[selected]) ? { kind: "enter", path: selected } : null;
    }
  }
  if (command && !press.shift && (key === "c" || key === "x" || key === "v")) return clipboardAction(key, selection, graph);
  if (command || (press.key !== "Delete" && press.key !== "Backspace")) return null;

  const commands = deleteSelectionCommands(graph, selection);
  return commands === null ? null : { kind: "transaction", commands };
}

function clipboardAction(key: "c" | "x" | "v", selection: Selection, graph: Graph): KeyAction | null {
  if (key === "v") return { kind: "paste" };
  if (!selection.nodes.some((path) => graph.nodes[path] !== undefined)) return null;
  if (key === "c") return { kind: "copy" };
  const commands = deleteSelectionCommands(graph, selection);
  return commands === null ? null : { kind: "cut", commands };
}
