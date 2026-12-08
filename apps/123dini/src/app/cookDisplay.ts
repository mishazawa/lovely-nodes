// What the app shows for one state of the editor: the cooked geometry of the
// display node of the current network for the viewport, and of the selected node for
// the spreadsheet (ADR 0010). Pure apart from the cache it threads.
import { displayHolder, parentOf, type Graph, type Path } from "@lovely-nodes/core";
import { operationOf } from "../adapter/index.js";
import { cook, EMPTY_STASH, type CookCache, type CookLog, type CookProblem, type CookResult, type GeometryStash } from "../cook/index.js";

export type DisplayCook = CookResult & {
  /** The display node of the network, if it has one. */
  readonly display: Path | undefined;
};

export function cookDisplay(graph: Graph, network: Path, cache: CookCache, stash: GeometryStash = EMPTY_STASH): DisplayCook {
  const display = displayHolder(graph, network);
  if (display === undefined) return { display, geometry: undefined, node: undefined, cache, problems: [], logs: [] };
  return { display, ...cook(graph, display, cache, operationOf, stash) };
}

/** The templated nodes of the network (ADR 0022) but its display node, which is drawn anyway: the viewport draws their wire. */
export function templatedNodes(graph: Graph, network: Path, display: Path | undefined): Path[] {
  const found: Path[] = [];
  for (const [path, node] of Object.entries(graph.nodes)) {
    if (node.flags.template === true && path !== display && parentOf(path) === network && operationOf(node.type) !== undefined) found.push(path);
  }
  return found.sort();
}

/**
 * The node the spreadsheet shows: the current selected node when it is a geometry
 * node of the current network, else the display node.
 */
export function sheetTarget(graph: Graph, network: Path, selected: Path | null, display: Path | undefined): Path | undefined {
  if (selected === null) return display;
  const node = graph.nodes[selected];
  if (node === undefined || parentOf(selected) !== network || operationOf(node.type) === undefined) return display;
  return selected;
}

/** The spreadsheet's cook: the display cook itself when it shows the display node, else the selected node cooked with the same cache. */
export function cookSheet(graph: Graph, display: DisplayCook, target: Path | undefined, stash: GeometryStash = EMPTY_STASH): DisplayCook {
  if (target === undefined || target === display.display) return display;
  return { display: target, ...cook(graph, target, display.cache, operationOf, stash) };
}

/** The problems and logs of the display and sheet cooks together, each once (the sheet's node is often upstream of the display). */
export function shownReports(display: DisplayCook, sheet: DisplayCook): { readonly problems: readonly CookProblem[]; readonly logs: readonly CookLog[] } {
  if (sheet === display) return { problems: display.problems, logs: display.logs };
  const problemKey = (problem: CookProblem) => `${problem.path}\u0000${problem.severity}\u0000${problem.message}\u0000${JSON.stringify(problem.range ?? null)}`;
  const seenProblems = new Set(display.problems.map(problemKey));
  const seenLogs = new Set(display.logs.map((log) => log.path));
  return {
    problems: [...display.problems, ...sheet.problems.filter((problem) => !seenProblems.has(problemKey(problem)))],
    logs: [...display.logs, ...sheet.logs.filter((log) => !seenLogs.has(log.path))],
  };
}
