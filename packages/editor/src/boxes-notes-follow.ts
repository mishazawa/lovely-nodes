import { parentOf, type Path, type StoreEvent } from "@lovely-nodes/core";
import type { BoxesAndNotes, NetworkBoxesAndNotes } from "./boxes-notes.js";

/**
 * Keeps boxes and notes in step with core's events, as `followLayoutEvents`
 * does for positions:
 * - a rename re-keys members, and a renamed subnet takes its network's boxes
 *   and notes along; a node reparented into another network leaves its box;
 * - a delete drops the node's membership, and a deleted subnet's network goes
 *   with it. The editor history entry of the delete keeps what was dropped,
 *   so undo puts it back.
 */
export function followBoxesAndNotesEvents(data: BoxesAndNotes, events: readonly StoreEvent[]): BoxesAndNotes {
  let next = data;
  for (const event of events) {
    if (event.type === "node:renamed") next = applyRenames(next, event.renames);
    else if (event.type === "node:deleted") next = applyDelete(next, event.path);
  }
  return next;
}

function applyRenames(data: BoxesAndNotes, renames: readonly { readonly from: Path; readonly to: Path }[]): BoxesAndNotes {
  const moved = new Map<Path, Path>();
  for (const { from, to } of renames) moved.set(from, to);
  let changed = false;
  const result: Record<Path, NetworkBoxesAndNotes> = {};
  for (const [network, items] of Object.entries(data)) {
    const nextNetwork = moved.get(network) ?? network;
    if (nextNetwork !== network) changed = true;
    const members: Record<Path, string> = {};
    for (const [path, box] of Object.entries(items.members)) {
      const nextPath = moved.get(path) ?? path;
      if (nextPath !== path) changed = true;
      // Reparented out of this network: the box stays behind.
      if (parentOf(nextPath) === nextNetwork) members[nextPath] = box;
    }
    result[nextNetwork] = { ...items, members };
  }
  return changed ? result : data;
}

function applyDelete(data: BoxesAndNotes, path: Path): BoxesAndNotes {
  const network = parentOf(path);
  const items = data[network];
  const isMember = items?.members[path] !== undefined;
  const ownsNetwork = data[path] !== undefined;
  if (!isMember && !ownsNetwork) return data;
  const next: Record<Path, NetworkBoxesAndNotes> = { ...data };
  delete next[path];
  if (items !== undefined && isMember) {
    const members = { ...items.members };
    delete members[path];
    next[network] = { ...items, members };
  }
  return next;
}
