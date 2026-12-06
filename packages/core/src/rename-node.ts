import type { NodeRename } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import type { Graph } from "./graph.js";
import { freeName } from "./naming.js";
import { nodesIn } from "./network.js";
import { childPath, isValidName, nameOf, parentOf } from "./path.js";
import { rekeySubtree } from "./rekey-subtree.js";

/**
 * Renames a node: re-keys it and every descendant and rewrites every wire that refers
 * to them. A name a sibling already has gets the lowest free numeric suffix.
 */
export function renameNode(graph: Graph, command: NodeRename): CommandResult {
  const { path } = command;
  if (!Object.hasOwn(graph.nodes, path)) return refuse({ type: "path-not-found", path });
  if (!isValidName(command.name)) return refuse({ type: "malformed-name", name: command.name });

  const oldName = nameOf(path);
  const parent = parentOf(path);
  const taken = new Set<string>();
  for (const sibling of nodesIn(graph, parent)) {
    if (sibling !== path) taken.add(nameOf(sibling));
  }
  const newPath = childPath(parent, freeName(command.name, taken, false));
  const inverse = [{ type: "node/rename" as const, path: newPath, name: oldName }];
  if (newPath === path) return { ok: true, graph, inverse, events: [] };

  const rekeyed = rekeySubtree(graph, path, newPath);
  return { ok: true, graph: rekeyed.graph, inverse, events: [{ type: "node:renamed", renames: rekeyed.renames }] };
}
