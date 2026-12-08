// The Group parm every operation on elements has, and the Group Type beside it, as in
// Houdini: a pattern (the geometry layer's `patternMask`: names, globs, numbers,
// ranges, `^`) over points or primitives, or for nodes that move points (Transform)
// also over edges (`edgePatternMask`, ADR 0015). An empty Group means every element.
import {
  edgePatternMask,
  geometryEdges,
  globMatch,
  groupTableOf,
  isEveryElement,
  patternMask,
  selectionFromPoints,
  selectionFromPrimitives,
  type ElementSelection,
  type Geometry,
  type GroupClass,
} from "../geometry/index.js";
import { menuToken, stringParm, type ParmDeclaration, type Parms } from "./declaration.js";

/** The `group` parm: a pattern, empty for every element. */
export function groupParm(help: string): ParmDeclaration {
  return { name: "group", label: "Group", kind: "string", default: "", help, groupMenu: true };
}

export const groupTypeParm: ParmDeclaration = {
  name: "grouptype",
  label: "Group Type",
  kind: "menu",
  default: "guess",
  menu: [
    { token: "guess", label: "Guess from Group" },
    { token: "points", label: "Points" },
    { token: "prims", label: "Primitives" },
  ],
  help: "Whether Group names points or primitives. Guess: points when it names a point group and no primitive group, else primitives.",
};

/** Group Type for nodes that work on the points of edges too (Transform). */
export const groupTypeWithEdgesParm: ParmDeclaration = {
  ...groupTypeParm,
  menu: [...(groupTypeParm.menu ?? []), { token: "edges", label: "Edges" }],
  help: "Whether Group names points, primitives or edges (the points at their ends). Guess: edges when it names an edge group or edges such as `p0-1` and nothing else, points when it names a point group and no primitive group, else primitives.",
};

/** The Group pattern of `parms`, trimmed. */
export function groupPattern(parms: Parms): string {
  return stringParm(parms, "group", "").trim();
}

/** Which class the Group names: the Group Type, or a guess from the groups the geometry has. */
export function groupClass(geometry: Geometry, parms: Parms): "point" | "primitive" {
  const token = menuToken(parms, groupTypeParm);
  if (token === "points") return "point";
  if (token === "prims") return "primitive";
  return guessGroupClass(geometry, groupPattern(parms));
}

/** As `groupClass`, for a node whose Group Type is `groupTypeWithEdgesParm`. */
export function groupClassWithEdges(geometry: Geometry, parms: Parms): "point" | "primitive" | "edge" {
  const token = menuToken(parms, groupTypeWithEdgesParm);
  if (token === "edges") return "edge";
  if (token === "points") return "point";
  if (token === "prims") return "primitive";
  const pattern = groupPattern(parms);
  return guessesEdges(geometry, pattern) ? "edge" : guessGroupClass(geometry, pattern);
}

/** True when every token of the pattern is an edge (`p3-7`, `p0-1-2`) or names only edge groups. */
export function guessesEdges(geometry: Geometry, pattern: string): boolean {
  const tokens = pattern
    .split(/\s+/)
    .map((token) => (token.startsWith("^") ? token.slice(1) : token))
    .filter((token) => token !== "" && token !== "*");
  if (tokens.length === 0) return false;
  const edgeNames = [...geometry.edgeGroups.keys()];
  const otherNames = [...groupTableOf(geometry, "point").groups.keys(), ...groupTableOf(geometry, "primitive").groups.keys()];
  return tokens.every((token) => {
    if (/^p\d+(-\d+)+$/.test(token)) return true;
    return edgeNames.some((name) => globMatch(token, name)) && !otherNames.some((name) => globMatch(token, name));
  });
}

/** Points when a name or glob of the pattern matches a point group and none matches a primitive group. */
export function guessGroupClass(geometry: Geometry, pattern: string): "point" | "primitive" {
  const names = pattern
    .split(/\s+/)
    .map((token) => (token.startsWith("^") ? token.slice(1) : token))
    .filter((token) => token !== "" && token !== "*" && !/^\d/.test(token));
  const matches = (groupClass: GroupClass): boolean => {
    const groups = [...groupTableOf(geometry, groupClass).groups.keys()];
    return names.some((name) => groups.some((group) => globMatch(name, group)));
  };
  return matches("point") && !matches("primitive") ? "point" : "primitive";
}

/**
 * The elements the Group selects, every class filled in (`selectionFromPoints` /
 * `selectionFromPrimitives`), or undefined when it selects everything.
 */
export function groupSelection(geometry: Geometry, parms: Parms): ElementSelection | undefined {
  const pattern = groupPattern(parms);
  if (isEveryElement(pattern)) return undefined;
  const elementClass = groupClass(geometry, parms);
  const mask = patternMask(groupTableOf(geometry, elementClass), pattern);
  return elementClass === "point" ? selectionFromPoints(geometry, mask) : selectionFromPrimitives(geometry, mask);
}

/** As `groupSelection` with Edges allowed: edges select the points at their ends. */
export function groupSelectionWithEdges(geometry: Geometry, parms: Parms): ElementSelection | undefined {
  const pattern = groupPattern(parms);
  if (isEveryElement(pattern)) return undefined;
  const elementClass = groupClassWithEdges(geometry, parms);
  if (elementClass === "edge") return selectionFromPoints(geometry, edgePoints(geometry, edgePatternMask(geometry, pattern)));
  const mask = patternMask(groupTableOf(geometry, elementClass), pattern);
  return elementClass === "point" ? selectionFromPoints(geometry, mask) : selectionFromPrimitives(geometry, mask);
}

/** One byte per point: 1 at either end of an edge set in `edgeMask` (over `geometryEdges`). */
export function edgePoints(geometry: Geometry, edgeMask: Uint8Array): Uint8Array {
  const edges = geometryEdges(geometry);
  const points = new Uint8Array(geometry.points.count);
  for (let e = 0; e < edgeMask.length; e++) {
    if (edgeMask[e] !== 1) continue;
    points[edges[e * 2] as number] = 1;
    points[edges[e * 2 + 1] as number] = 1;
  }
  return points;
}
