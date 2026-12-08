// The Group parm every operation on elements has, and the Group Type beside it, as in
// Houdini: a pattern (the geometry layer's `patternMask`: names, globs, numbers,
// ranges, `^`) over points or primitives. An empty Group means every element.
import {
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
  return { name: "group", label: "Group", kind: "string", default: "", help };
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
