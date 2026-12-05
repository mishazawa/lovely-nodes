import type { Command, Graph } from "@lovely-nodes/core";
import type { Selection } from "./scene.js";

/** The parts of a keyboard event the network view's keymap reads. */
export type KeyPress = {
  readonly key: string;
  readonly meta: boolean;
  readonly ctrl: boolean;
  readonly shift: boolean;
};

export type KeyAction =
  | { readonly kind: "transaction"; readonly commands: readonly Command[] }
  | { readonly kind: "undo" }
  | { readonly kind: "redo" }
  | { readonly kind: "tab-menu" };

/**
 * Maps a key press to what the view should do, or null for keys it leaves alone.
 * Delete / Backspace removes the selected wire, else the selected node, as one
 * transaction. Cmd+Z (Ctrl+Z) undoes, Cmd+Shift+Z redoes. Tab opens the Tab
 * menu.
 */
export function keyAction(press: KeyPress, selection: Selection, graph: Graph): KeyAction | null {
  const command = press.meta || press.ctrl;
  if (command && press.key.toLowerCase() === "z") return press.shift ? { kind: "redo" } : { kind: "undo" };
  if (press.key === "Tab" && !command && !press.shift) return { kind: "tab-menu" };
  if (command || (press.key !== "Delete" && press.key !== "Backspace")) return null;

  const wire = selection.wire;
  if (wire !== null && graph.wires.some((candidate) => candidate.to.node === wire.node && candidate.to.input === wire.input)) {
    return { kind: "transaction", commands: [{ type: "wire/disconnect", to: wire }] };
  }
  if (selection.node !== null && graph.nodes[selection.node] !== undefined) {
    return { kind: "transaction", commands: [{ type: "node/delete", path: selection.node }] };
  }
  return null;
}
