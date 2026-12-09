// What pressing a button parm does. lovely-nodes tells the app which button on which
// node was pressed (its ADR 0026); the app does the work. Pure: the stash and the cook
// cache go in and come out, and main.ts keeps them. For now the only button is File
// Cache's Save to Cache (ADR 0008).
import type { Graph, Path } from "@lovely-nodes/core";
import { declarationOf, operationOf } from "../adapter/index.js";
import { OPEN_FILE_BUTTON, fileDeclaration } from "../operations/index.js";
import { saveToStash, type CookCache, type CookProblem, type GeometryStash } from "../cook/index.js";

export type ButtonPress = { readonly path: Path; readonly parm: string };

export type PressOutcome = {
  readonly stash: GeometryStash;
  readonly cache: CookCache;
  /** Why the press did nothing, to show on the node until the next edit; empty when it worked. */
  readonly problems: readonly CookProblem[];
};

/** Whether the press is a File node's Open File…, which the main thread handles: it picks a file. */
export function opensFile(graph: Graph, press: ButtonPress): boolean {
  const node = graph.nodes[press.path];
  return node !== undefined && press.parm === OPEN_FILE_BUTTON.name && declarationOf(node.type) === fileDeclaration;
}

/** The new stash and cache after a press, or undefined for a button the app does not handle. */
export function pressButton(graph: Graph, press: ButtonPress, cache: CookCache, stash: GeometryStash): PressOutcome | undefined {
  const node = graph.nodes[press.path];
  const use = node === undefined ? undefined : operationOf(node.type)?.stash;
  if (use === undefined || use.saveButton !== press.parm) return undefined;
  const saved = saveToStash(graph, press.path, cache, operationOf, stash);
  return saved.type === "saved" ? { stash: saved.stash, cache: saved.cache, problems: [] } : { stash, cache, problems: [saved.problem] };
}
