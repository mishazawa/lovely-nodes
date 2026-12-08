import { isDot, parentOf, type Command, type FlagName, type Graph, type Path } from "@lovely-nodes/core";
import { nodesIn } from "./auto-layout.js";
import type { Selection } from "./scene.js";

/** The flags a key toggles on many nodes at once; display goes to one node only. */
export type ToggledFlag = Exclude<FlagName, "display">;

/**
 * The transaction that toggles `flag` on the selected nodes (the `bypass`
 * and `lock` keys, Shift+W for template), or null when no selected node can carry it.
 * Dots have no flags and are left out. When every one has the flag it comes
 * off all of them, else it goes on all of them, as in Houdini: a mixed
 * selection ends up with it. Only the nodes whose flag changes get a `flag/set`.
 */
export function toggleSelectionFlagCommands(graph: Graph, selection: Selection, flag: ToggledFlag): Command[] | null {
  const paths = flaggable(graph, selection.nodes);
  if (paths.length === 0) return null;
  const value = !paths.every((path) => graph.nodes[path]?.flags[flag] === true);
  const commands: Command[] = [];
  for (const path of paths) {
    if ((graph.nodes[path]?.flags[flag] === true) !== value) commands.push({ type: "flag/set", path, flag, value });
  }
  return commands;
}

/**
 * The transaction that puts the display flag on the selection (the `display`
 * key, R), or null when it is already there or the selection is not exactly
 * one node able to hold it: with several nodes selected the key does nothing.
 */
export function displaySelectionCommands(graph: Graph, selection: Selection): Command[] | null {
  const target = singleFlaggable(graph, selection);
  if (target === null || graph.nodes[target]?.flags.display === true) return null;
  return [{ type: "flag/set", path: target, flag: "display", value: true }];
}

/**
 * The transaction that moves the template flag to the one selected node (the
 * `template` key, W), as `moveTemplateCommands` does; null when the selection
 * is not exactly one node able to hold it. Shift+W adds instead
 * (`toggleSelectionFlagCommands`).
 */
export function templateSelectionCommands(graph: Graph, selection: Selection): Command[] | null {
  const target = singleFlaggable(graph, selection);
  return target === null ? null : moveTemplateCommands(graph, target);
}

/**
 * The transaction that moves the template flag to `path` the way display
 * moves (a plain click on a template strip, the `template` key): on `path`,
 * off every sibling in its network. When `path` is already the only one with
 * it, it comes off. Null for a missing node or a dot.
 */
export function moveTemplateCommands(graph: Graph, path: Path): Command[] | null {
  if (flaggable(graph, [path]).length === 0) return null;
  const others: Path[] = [];
  for (const sibling of nodesIn(graph, parentOf(path))) {
    if (sibling !== path && graph.nodes[sibling]?.flags.template === true) others.push(sibling);
  }
  const on = graph.nodes[path]?.flags.template === true;
  if (on && others.length === 0) return [{ type: "flag/set", path, flag: "template", value: false }];
  const commands: Command[] = [];
  if (!on) commands.push({ type: "flag/set", path, flag: "template", value: true });
  for (const other of others) commands.push({ type: "flag/set", path: other, flag: "template", value: false });
  return commands;
}

/** The selected node when exactly one is selected and it can carry a flag, else null. */
function singleFlaggable(graph: Graph, selection: Selection): Path | null {
  if (selection.nodes.length !== 1) return null;
  const paths = flaggable(graph, selection.nodes);
  return paths[0] ?? null;
}

/** The paths of `paths` that name a node able to carry a flag: present and not a dot. */
function flaggable(graph: Graph, paths: readonly Path[]): Path[] {
  const result: Path[] = [];
  for (const path of paths) {
    const node = graph.nodes[path];
    if (node !== undefined && !isDot(node)) result.push(path);
  }
  return result;
}
