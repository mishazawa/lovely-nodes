// A node's selector (ADR 0016): which class its group pattern names for the
// geometry it works on, and which elements of that class the pattern picks now, so
// the viewport can start from them. Pure.
import { edgePatternMask, groupTableOf, patternMask, type Geometry } from "../geometry/index.js";
import type { Parms, SelectorClass, SelectorDeclaration } from "./declaration.js";
import { guessesEdges, guessGroupClass } from "./groupParms.js";

const TOKEN_CLASS: Readonly<Record<string, SelectorClass>> = { points: "point", prims: "primitive", edges: "edge" };

/** The menu token of the Group Type for `elementClass`. */
export const CLASS_TOKEN: Readonly<Record<SelectorClass, string>> = { point: "points", primitive: "prims", edge: "edges" };

/** The class the pattern names: the type parm's, a guess from `geometry` for Guess, else the first class. */
export function selectorClass(selector: SelectorDeclaration, geometry: Geometry, parms: Parms): SelectorClass {
  const first = selector.classes[0] ?? "primitive";
  if (selector.typeParm === undefined) return first;
  const token = parms[selector.typeParm];
  const named = typeof token === "string" ? TOKEN_CLASS[token] : undefined;
  if (named !== undefined && selector.classes.includes(named)) return named;
  const pattern = String(parms[selector.parm] ?? "").trim();
  if (selector.classes.includes("edge") && guessesEdges(geometry, pattern)) return "edge";
  const guessed = guessGroupClass(geometry, pattern);
  return selector.classes.includes(guessed) ? guessed : first;
}

/**
 * The numbers of the elements of `elementClass` the pattern picks, ascending (edges
 * numbered as in `geometryEdges`). Empty for an empty pattern: the selection starts
 * from nothing, as Houdini's does.
 */
export function selectorElements(geometry: Geometry, elementClass: SelectorClass, pattern: string): number[] {
  if (pattern.trim() === "") return [];
  const mask = elementClass === "edge" ? edgePatternMask(geometry, pattern) : patternMask(groupTableOf(geometry, elementClass), pattern);
  const out: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i] === 1) out.push(i);
  return out;
}
