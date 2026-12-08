import {
  ROOT,
  SUBNET_TYPE,
  baseNameOfType,
  childPath,
  nameOf,
  parentOf,
  type Command,
  type Path,
} from "@lovely-nodes/core";
import type { HistoryEntry } from "./history.js";

/** Names listed in a note before the rest are counted ("delete a, b and 3 more"). */
const NAMES_SHOWN = 2;

/**
 * The short note an undo or redo shows when none of its changes is in `network`, the
 * network the view shows after it, so the user would not see what happened, e.g.
 * "Undo: delete hflip1 in /". `entry` is the entry in its forward form: `graph`
 * holds the change it stands for (what redo dispatches) and `layout` its
 * positions. Null when the entry touched the current network.
 */
export function historyNote(kind: "undo" | "redo", entry: HistoryEntry, network: Path): string | null {
  const touched = touchedNetworks(entry);
  if (touched.length === 0 || touched.includes(network)) return null;
  const action = describeEntry(entry);
  if (action === null) return null;
  return `${kind === "undo" ? "Undo" : "Redo"}: ${action.text} in ${action.network}`;
}

/** The networks an entry changes: where its commands act and where the nodes it moved live. */
export function touchedNetworks(entry: HistoryEntry): Path[] {
  const networks = new Set<Path>();
  for (const command of entry.graph ?? []) {
    for (const network of commandNetworks(command)) networks.add(network);
  }
  if (entry.layout !== null) {
    for (const path of [...Object.keys(entry.layout.before), ...Object.keys(entry.layout.after)]) {
      networks.add(parentOf(path));
    }
  }
  return [...networks];
}

function commandNetworks(command: Command): Path[] {
  switch (command.type) {
    case "node/create":
      return [command.parent];
    case "node/reparent":
      return [parentOf(command.path), command.parent];
    case "node/delete":
    case "node/rename":
    case "parm/set":
    case "multiparm/insert":
    case "multiparm/remove":
    case "flag/set":
      return [parentOf(command.path)];
    case "wire/connect":
    case "wire/disconnect":
      return [parentOf(command.to.node)];
    case "wire/reorder":
      return [parentOf(command.node)];
  }
}

/**
 * What an entry did, in a few words, and the network it did it in. Node-level changes
 * win over wiring: a delete that also removed wires is "delete hflip1". A layout-only
 * entry is a move.
 */
function describeEntry(entry: HistoryEntry): { text: string; network: Path } | null {
  const commands = entry.graph ?? [];
  const reparents = commands.filter((command) => command.type === "node/reparent");
  const creates = commands.filter((command) => command.type === "node/create");
  // A subnet's children go with it: name only the outermost deleted nodes. An inverse
  // may delete the children first, so the subnet is not always the first delete.
  const deletedPaths = new Set(commands.flatMap((command) => (command.type === "node/delete" ? [command.path] : [])));
  const deletes = commands.flatMap((command) =>
    command.type === "node/delete" && !hasAncestorIn(command.path, deletedPaths) ? [command] : [],
  );

  if (reparents.length > 0) {
    const subnet = creates.find((command) => command.nodeType === SUBNET_TYPE);
    if (subnet !== undefined) {
      const name = subnet.name ?? baseNameOfType(SUBNET_TYPE);
      return { text: `collapse into ${name}`, network: subnet.parent };
    }
    const removed = deletes[0];
    if (removed !== undefined) return { text: `extract ${nameOf(removed.path)}`, network: parentOf(removed.path) };
    const first = reparents[0];
    if (first !== undefined) {
      return { text: `move ${names(reparents.map((command) => command.path))}`, network: first.parent };
    }
  }
  const firstDelete = deletes[0];
  if (firstDelete !== undefined) {
    return { text: `delete ${names(deletes.map((command) => command.path))}`, network: parentOf(firstDelete.path) };
  }
  // A new subnet's boundary nodes are part of creating it.
  const createdPaths = new Set(creates.map((command) => (command.name === undefined ? "" : childPath(command.parent, command.name))));
  const outermost = creates.filter((command) => !createdPaths.has(command.parent));
  const firstCreate = outermost[0];
  if (firstCreate !== undefined) {
    const created = outermost.map((command) => command.name ?? baseNameOfType(command.nodeType));
    return { text: `create ${nameList(created)}`, network: firstCreate.parent };
  }
  for (const command of commands) {
    switch (command.type) {
      case "node/rename":
        return { text: `rename ${nameOf(command.path)} to ${command.name}`, network: parentOf(command.path) };
      case "parm/set":
        return { text: `set ${command.parm} on ${nameOf(command.path)}`, network: parentOf(command.path) };
      case "flag/set":
        return { text: `set ${command.flag} on ${nameOf(command.path)}`, network: parentOf(command.path) };
      default:
        break;
    }
  }
  const wired = commands.find((command) => command.type === "wire/connect" || command.type === "wire/disconnect");
  if (wired !== undefined) return { text: `rewire ${nameOf(wired.to.node)}`, network: parentOf(wired.to.node) };
  const reordered = commands.find((command) => command.type === "wire/reorder");
  if (reordered !== undefined) return { text: `reorder ${nameOf(reordered.node)}`, network: parentOf(reordered.node) };

  const moved = entry.layout === null ? [] : Object.keys(entry.layout.after);
  const firstMoved = moved[0];
  if (firstMoved !== undefined) return { text: `move ${names(moved)}`, network: parentOf(firstMoved) };
  return null;
}

function hasAncestorIn(path: Path, paths: ReadonlySet<Path>): boolean {
  for (let parent = parentOf(path); parent !== ROOT; parent = parentOf(parent)) {
    if (paths.has(parent)) return true;
  }
  return false;
}

function names(paths: readonly Path[]): string {
  return nameList(paths.map(nameOf));
}

function nameList(list: readonly string[]): string {
  const shown = list.slice(0, NAMES_SHOWN).join(", ");
  const rest = list.length - NAMES_SHOWN;
  return rest > 0 ? `${shown} and ${rest} more` : shown;
}
