// What the app shows for one state of the editor: the cooked geometry of the
// display node of the current network. Pure apart from the cache it threads.
import { displayHolder, type Graph, type Path } from "@lovely-nodes/core";
import { operationOf } from "../adapter/index.js";
import { cook, EMPTY_STASH, type CookCache, type CookResult, type GeometryStash } from "../cook/index.js";

export type DisplayCook = CookResult & {
  /** The display node of the network, if it has one. */
  readonly display: Path | undefined;
};

export function cookDisplay(graph: Graph, network: Path, cache: CookCache, stash: GeometryStash = EMPTY_STASH): DisplayCook {
  const display = displayHolder(graph, network);
  if (display === undefined) return { display, geometry: undefined, node: undefined, cache, problems: [], logs: [] };
  return { display, ...cook(graph, display, cache, operationOf, stash) };
}
