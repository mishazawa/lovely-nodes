import { isDot, type Command, type FlagName, type Graph, type Path } from "@lovely-nodes/core";
import type { Selection } from "./scene.js";

/** The flags a key toggles on many nodes at once; display goes to one node only. */
export type ToggledFlag = Exclude<FlagName, "display">;

/**
 * The transaction that toggles `flag` on the selected nodes (the `bypass`,
 * `template` and `lock` keys), or null when no selected node can carry it.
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
 * key, R), or null when it is already there or nothing selected can hold it.
 * A network has one display node, so it goes to one node: the current node,
 * else (a dot is current) the last selected node that is not a dot.
 */
export function displaySelectionCommands(graph: Graph, selection: Selection): Command[] | null {
  const target = displayTarget(graph, selection);
  if (target === null || graph.nodes[target]?.flags.display === true) return null;
  return [{ type: "flag/set", path: target, flag: "display", value: true }];
}

function displayTarget(graph: Graph, selection: Selection): Path | null {
  const current = selection.current;
  if (current !== null && flaggable(graph, [current]).length === 1) return current;
  const paths = flaggable(graph, selection.nodes);
  return paths[paths.length - 1] ?? null;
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
