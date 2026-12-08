// Selectors (ADR 0016): Enter over the viewport picks elements for a node's group
// pattern, as in Houdini. Which node and parm a selector is for, what it starts from,
// and the commands that end it. Pure: selectorFlow.ts cooks the input and runs the commands.
import { parentOf, type Command, type Graph, type Path } from "@lovely-nodes/core";
import { operationOf } from "../adapter/index.js";
import { edgesPattern, numbersPattern, type Geometry } from "../geometry/index.js";
import { CLASS_TOKEN, selectorClass, selectorElements, type Parms, type PlainParmValue, type SelectorDeclaration } from "../operations/index.js";
import type { ComponentSelection, SelectorStart } from "../viewport/index.js";

/** The node a selector is for, the parm it writes, and the node wired into its first input (whose geometry is picked from). */
export type SelectorTarget = {
  readonly path: Path;
  readonly selector: SelectorDeclaration;
  readonly input: Path;
};

/**
 * The selector for the current node, else the display node, of `network`: one whose
 * operation declares a selector and whose first input is wired. Undefined otherwise.
 */
export function selectorTarget(graph: Graph, network: Path, current: Path | null, display: Path | undefined): SelectorTarget | undefined {
  const path = current !== null && parentOf(current) === network ? current : display;
  if (path === undefined) return undefined;
  const node = graph.nodes[path];
  const selector = node === undefined ? undefined : operationOf(node.type)?.declaration.selector;
  if (selector === undefined) return undefined;
  const wire = graph.wires.find((candidate) => candidate.to.node === path && candidate.to.input === 0);
  if (wire === undefined) return undefined;
  return { path, selector, input: wire.from.node };
}

/** What the viewport starts from: the class the node's pattern names and the elements it picks in `geometry` (the input's). */
export function selectorStart(graph: Graph, target: SelectorTarget, geometry: Geometry): SelectorStart {
  const parms = plainParms(graph, target.path);
  const elementClass = selectorClass(target.selector, geometry, parms);
  const pattern = String(parms[target.selector.parm] ?? "");
  const name = target.path.slice(target.path.lastIndexOf("/") + 1);
  return {
    prompt: `${name} · ${target.selector.parm}`,
    types: target.selector.classes,
    selection: { type: elementClass, elements: selectorElements(geometry, elementClass, pattern) },
  };
}

/** The node's parms that hold plain values; an expression's parm is left out (its value is the cook's). */
function plainParms(graph: Graph, path: Path): Parms {
  const out: Record<string, PlainParmValue> = {};
  for (const [name, value] of Object.entries(graph.nodes[path]?.parms ?? {})) if (typeof value !== "object") out[name] = value;
  return out;
}

/** Accepting: the picks written as the node's pattern, and its Group Type set to their class; only what changes. */
export function acceptSelector(graph: Graph, target: SelectorTarget, selection: ComponentSelection): Command[] {
  const parms = graph.nodes[target.path]?.parms ?? {};
  const pattern = selection.type === "edge" ? edgesPattern(selection.pairs ?? []) : numbersPattern(selection.elements);
  const wanted: [string, string][] = [[target.selector.parm, pattern]];
  if (target.selector.typeParm !== undefined) wanted.push([target.selector.typeParm, CLASS_TOKEN[selection.type]]);
  return wanted.filter(([parm, value]) => parms[parm] !== value).map(([parm, value]) => ({ type: "parm/set", path: target.path, parm, value }));
}

/**
 * Cancelling a selector that G or Delete started on a node it made: the display flag
 * back on the node before, and the made node gone.
 */
export function cancelMadeNode(made: Path, before: Path): Command[] {
  return [
    { type: "flag/set", path: before, flag: "display", value: true },
    { type: "node/delete", path: made },
  ];
}
