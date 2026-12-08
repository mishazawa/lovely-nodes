// The ▾ menu of a Group parm (a declaration's `groupMenu`): the group names of the
// node's first input, as Houdini lists them. Pure: main.ts cooks the input and hands
// it in when the menu opens.
import type { Graph, Path } from "@lovely-nodes/core";
import type { ParmMenuItem } from "@lovely-nodes/editor";
import { operationOf } from "../adapter/index.js";
import { groupTableOf, type Geometry } from "../geometry/index.js";
import type { OperationDeclaration } from "../operations/index.js";

/** A class whose groups a menu can list. */
type MenuClass = "point" | "vertex" | "primitive" | "edge";

const CLASS_ORDER: readonly MenuClass[] = ["primitive", "point", "edge", "vertex"];
const PLURAL: Readonly<Record<MenuClass, string>> = { point: "points", vertex: "vertices", primitive: "primitives", edge: "edges" };

/** What a Group Type or Run Over token says about the class; undefined for Guess and anything else. */
const TOKEN_CLASS: Readonly<Record<string, MenuClass>> = {
  points: "point",
  point: "point",
  prims: "primitive",
  primitive: "primitive",
  primitives: "primitive",
  edges: "edge",
  edge: "edge",
  vertices: "vertex",
  vertex: "vertex",
};

/** The node at `path` and its first input's node, when the parm has a group menu and the input is wired. */
export function groupMenuSource(graph: Graph, path: Path, parm: string): { readonly input: Path; readonly classes: readonly MenuClass[] } | undefined {
  const node = graph.nodes[path];
  const declaration = node === undefined ? undefined : operationOf(node.type)?.declaration;
  if (declaration?.parms.find((candidate) => candidate.name === parm)?.groupMenu !== true) return undefined;
  const wire = graph.wires.find((candidate) => candidate.to.node === path && candidate.to.input === 0);
  if (wire === undefined) return undefined;
  return { input: wire.from.node, classes: menuClasses(declaration, node?.parms ?? {}) };
}

/**
 * Which classes' groups to list: the one the node's Group Type (or Run Over, Class)
 * names, else the classes its selector picks, else all.
 */
function menuClasses(declaration: OperationDeclaration, parms: Readonly<Record<string, unknown>>): readonly MenuClass[] {
  const typeParm = declaration.selector?.typeParm ?? (declaration.parms.some((parm) => parm.name === "class") ? "class" : undefined);
  const token = typeParm === undefined ? undefined : parms[typeParm];
  const named = typeof token === "string" ? TOKEN_CLASS[token] : undefined;
  if (named !== undefined) return [named];
  return declaration.selector?.classes ?? CLASS_ORDER;
}

/** The group names of `geometry` in `classes`, primitives first; each label says its class when several are listed. */
export function groupMenuItems(geometry: Geometry, classes: readonly MenuClass[]): ParmMenuItem[] {
  const shown = CLASS_ORDER.filter((groupClass) => classes.includes(groupClass));
  const items: ParmMenuItem[] = [];
  for (const groupClass of shown) {
    const names = groupClass === "edge" ? [...geometry.edgeGroups.keys()] : [...groupTableOf(geometry, groupClass).groups.keys()];
    for (const name of names.sort()) items.push(shown.length > 1 ? { token: name, label: `${name} (${PLURAL[groupClass]})` } : { token: name });
  }
  return items;
}
