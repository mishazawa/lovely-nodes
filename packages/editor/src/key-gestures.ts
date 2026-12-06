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
  | { readonly kind: "up" };

/**
 * Maps a key press to what the view should do, or null for keys it leaves
 * alone. Cmd is `meta` on macOS; `ctrl` counts as Cmd too.
 * - Delete / Backspace removes the selection as one transaction
 *   (`deleteSelectionCommands`: an unbroken chain is bridged).
 * - Cmd+Z undoes, Cmd+Shift+Z redoes.
 * - Cmd+A selects every node of `network`, keeping the current node.
 * - Tab opens the Tab menu.
 * - **I** enters the current node when it is a subnet; **U** goes up a network.
 */
export function keyAction(press: KeyPress, selection: Selection, graph: Graph, network: Path): KeyAction | null {
  const command = press.meta || press.ctrl;
  const key = press.key.toLowerCase();
  if (command && key === "z") return press.shift ? { kind: "redo" } : { kind: "undo" };
  if (command && key === "a" && !press.shift) return { kind: "select", selection: selectNodes(nodesIn(graph, network), selection.current) };
  if (press.key === "Tab" && !command && !press.shift) return { kind: "tab-menu" };
  if (!command && !press.shift) {
    if (key === "u") return { kind: "up" };
    if (key === "i") {
      const selected = selection.current;
      return selected !== null && isSubnet(graph.nodes[selected]) ? { kind: "enter", path: selected } : null;
    }
  }
  if (command || (press.key !== "Delete" && press.key !== "Backspace")) return null;

  const commands = deleteSelectionCommands(graph, selection);
  return commands === null ? null : { kind: "transaction", commands };
}
