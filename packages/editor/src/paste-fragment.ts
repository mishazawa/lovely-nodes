import {
  applyTransaction,
  childPath,
  freeName,
  getNodeType,
  isExpression,
  isFixedParm,
  nameOf,
  parentOf,
  portsOf,
  rewriteNodePath,
  rewriteReferences,
  ROOT,
  type Command,
  type Flags,
  type Graph,
  type GraphNode,
  type NodeTypeRegistry,
  type ParmTemplate,
  type ParmValue,
  type Path,
  type ReferenceMoves,
  type Wire,
} from "@lovely-nodes/core";
import { declaredParms as declaredParmsOf } from "@lovely-nodes/core";
import { nodesIn } from "./auto-layout.js";
import { topLevelCorner, type Fragment } from "./fragment.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import type { Layout } from "./layout.js";
import type { Selection } from "./scene.js";
import { selectNodes } from "./selection.js";

export type PasteInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  readonly fragment: Fragment;
  /** The network pasted into: the current network. */
  readonly network: Path;
  readonly layout: Layout;
  /** Where the top-left corner of the pasted top-level nodes' bounding box lands. */
  readonly corner: Point;
  /**
   * Wires from nodes of `graph` that are not pasted into the fragment's nodes:
   * `from` in the graph's paths, `to` in the fragment's. Each is connected to
   * the pasted copy, in input order with the fragment's own wires, so an
   * Alt+drag copy keeps its inputs. None when absent.
   */
  readonly inputsFrom?: readonly Wire[];
};

export type PasteResult = {
  /** One transaction: every `node/create` (parents before children), then every `wire/connect`. */
  readonly transaction: readonly Command[];
  /** The pasted top-level nodes, as named in `network`. */
  readonly paths: readonly Path[];
  /** `layout` with every pasted node that had a position placed. */
  readonly layout: Layout;
  /** The pasted top-level nodes; the last one is current. */
  readonly selection: Selection;
};

/**
 * Plans pasting `fragment` into `network` as one transaction of ordinary
 * commands. Top-level nodes keep their names when free and are suffixed
 * otherwise (as core would, named up front so the wires can refer to them);
 * nodes inside a pasted subnet keep theirs. Their display flags are dropped
 * unless `network` is empty, so a paste never takes display from the nodes
 * already there. Nodes of a type `types` lacks are left out with everything
 * inside them and their wires, and so are parms the type does not declare (or
 * of the wrong kind) and wires to ports a node does not have. Expressions are
 * rewritten with core's `rewriteReferences` from where the fragment was copied
 * (`fragment.network`, else `network`) to where each node lands: a reference to
 * a pasted node follows it to its new name, any other keeps its target, its path
 * recomputed from the copy. A `node` parm's plain path is rewritten the same way
 * with `rewriteNodePath` (ADR 0030): a block's begin copied with its end points at
 * the copied end, one copied alone keeps its end. Null when nothing is left to
 * paste or core would refuse the transaction.
 */
export function pasteFragment(input: PasteInput): PasteResult | null {
  const { graph, types, fragment, network } = input;
  const fragmentPaths = pastablePaths(fragment.graph, types);
  if (fragmentPaths.length === 0) return null;

  const taken = new Set(nodesIn(graph, network).map(nameOf));
  const keepDisplay = taken.size === 0;
  const renamed = new Map<Path, Path>();
  const tops: Path[] = [];

  // Sorted paths put every parent before its children.
  for (const path of fragmentPaths) {
    if (parentOf(path) === ROOT) {
      const name = freeName(nameOf(path), taken, false);
      taken.add(name);
      const target = childPath(network, name);
      renamed.set(path, target);
      tops.push(target);
    } else {
      renamed.set(path, childPath(renamed.get(parentOf(path)) ?? ROOT, nameOf(path)));
    }
  }

  const copiedFrom = fragment.network ?? network;
  const moved = new Map<Path, Path>();
  for (const [path, target] of renamed) moved.set(underNetwork(copiedFrom, path), target);

  const transaction: Command[] = [];
  for (const [path, target] of renamed) {
    const node = fragment.graph.nodes[path];
    if (node === undefined) continue;
    const top = parentOf(path) === ROOT;
    const moves = { holderFrom: underNetwork(copiedFrom, path), holderTo: target, moved };
    const parms = withReferencesRewritten(declaredParms(node, types), nodeParmsOf(node, types), moves);
    transaction.push(createCommand(node, parentOf(target), nameOf(target), parms, pastedFlags(node.flags, top && !keepDisplay)));
  }

  const outside = new Set(input.inputsFrom ?? []);
  for (const wire of wiresInPasteOrder([...fragment.graph.wires, ...outside])) {
    const isOutside = outside.has(wire);
    const from = isOutside ? wire.from.node : renamed.get(wire.from.node);
    const to = renamed.get(wire.to.node);
    if (from === undefined || to === undefined) continue;
    if (!isOutside && !portsExist(fragment.graph, types, wire)) continue;
    transaction.push({ type: "wire/connect", from: { node: from, output: wire.from.output }, to: { node: to, input: wire.to.input } });
  }

  if (!applyTransaction(graph, transaction, types).ok) return null;
  return {
    transaction,
    paths: tops,
    layout: placedLayout(input, renamed),
    selection: selectNodes(tops),
  };
}

/**
 * Where the pasted block's corner goes so the block is centred on `cursor`:
 * the bounding box of the fragment's top-level nodes (their boxes included).
 */
export function cornerUnderCursor(fragment: Fragment, cursor: Point): Point {
  let width = 0;
  let height = 0;
  for (const [path, position] of Object.entries(fragment.positions)) {
    if (parentOf(path) !== ROOT) continue;
    width = Math.max(width, position.x + NODE_WIDTH);
    height = Math.max(height, position.y + NODE_HEIGHT);
  }
  if (width === 0 && height === 0) return { x: cursor.x - NODE_WIDTH / 2, y: cursor.y - NODE_HEIGHT / 2 };
  return { x: cursor.x - width / 2, y: cursor.y - height / 2 };
}

/** The fragment's node paths, sorted, without nodes of an unknown type and anything inside them. */
function pastablePaths(fragment: Graph, types: NodeTypeRegistry): Path[] {
  const skipped: Path[] = [];
  const paths: Path[] = [];
  for (const path of Object.keys(fragment.nodes).sort()) {
    const node = fragment.nodes[path];
    if (node === undefined) continue;
    if (skipped.some((root) => path.startsWith(`${root}/`))) continue;
    if (getNodeType(types, node.type) === undefined) {
      skipped.push(path);
      continue;
    }
    paths.push(path);
  }
  return paths;
}

function createCommand(
  node: GraphNode,
  parent: Path,
  name: string,
  parms: Readonly<Record<string, ParmValue>>,
  flags: Flags,
): Command {
  const command: Command = { type: "node/create", nodeType: node.type, parent, name, parms };
  return Object.keys(flags).length === 0 ? command : { ...command, flags };
}

/**
 * The node's parms its type declares with a value of the right kind or an expression
 * (any kind may hold one, ADR 0023), except an expression on a parm fixed at creation.
 */
function declaredParms(node: GraphNode, types: NodeTypeRegistry): Record<string, ParmValue> {
  const nodeType = getNodeType(types, node.type);
  const parms: Record<string, ParmValue> = {};
  if (nodeType === undefined) return parms;
  // Tuple components and multiparm instances included (ADR 0029); a count takes no expression.
  for (const { template, countOf } of declaredParmsOf(nodeType, node.parms)) {
    const value = node.parms[template.name];
    if (value === undefined) continue;
    const fits = isExpression(value) ? !isFixedParm(node.type, template.name) && countOf === null : fitsTemplate(value, template);
    if (fits) parms[template.name] = value;
  }
  return parms;
}

/** A fragment path (`/` standing for `network`) as an absolute path: `/blur1` copied from `/net` → `/net/blur1`. */
function underNetwork(network: Path, path: Path): Path {
  return network === ROOT ? path : `${network}${path}`;
}

/**
 * `parms` with every expression's references (ADR 0023) and every plain path of a
 * `node` parm (`nodeParms`, ADR 0030) rewritten for the paste.
 */
function withReferencesRewritten(
  parms: Readonly<Record<string, ParmValue>>,
  nodeParms: ReadonlySet<string>,
  moves: ReferenceMoves,
): Record<string, ParmValue> {
  const rewritten: Record<string, ParmValue> = {};
  for (const [name, value] of Object.entries(parms)) {
    if (isExpression(value)) rewritten[name] = { expr: rewriteReferences(value.expr, moves) };
    else if (typeof value === "string" && nodeParms.has(name)) rewritten[name] = rewriteNodePath(value, moves);
    else rewritten[name] = value;
  }
  return rewritten;
}

/** The names of the node's `node` parms, as its type declares them. */
function nodeParmsOf(node: GraphNode, types: NodeTypeRegistry): ReadonlySet<string> {
  const names = new Set<string>();
  const nodeType = getNodeType(types, node.type);
  if (nodeType === undefined) return names;
  // Every parm the node stores, multiparm instances included (`obj2`).
  for (const { template } of declaredParmsOf(nodeType, node.parms)) {
    if (template.type === "node") names.add(template.name);
  }
  return names;
}

function fitsTemplate(value: ParmValue, template: ParmTemplate): boolean {
  switch (template.type) {
    case "int":
      return Number.isInteger(value);
    case "float":
    case "color":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
    case "menu":
    case "node":
      return typeof value === "string";
    case "toggle":
      return typeof value === "boolean";
    case "button":
    case "multi":
    case "folder":
    case "ramp":
      return false;
  }
}

function pastedFlags(flags: Flags, dropDisplay: boolean): Flags {
  const result: { display?: true; bypass?: true } = {};
  if (flags.display === true && !dropDisplay) result.display = true;
  if (flags.bypass === true) result.bypass = true;
  return result;
}

/** By input node, then input index, so a multi-input's wires append in order. */
function wiresInPasteOrder(wires: readonly Wire[]): Wire[] {
  return [...wires].sort((a, b) => {
    if (a.to.node !== b.to.node) return a.to.node < b.to.node ? -1 : 1;
    return a.to.input - b.to.input;
  });
}

/** Whether both ends of `wire` are ports their nodes have (any index of a multi-input). */
function portsExist(fragment: Graph, types: NodeTypeRegistry, wire: Wire): boolean {
  const fromNode = fragment.nodes[wire.from.node];
  const toNode = fragment.nodes[wire.to.node];
  const fromPorts = fromNode === undefined ? undefined : portsOf(fromNode, types);
  const toPorts = toNode === undefined ? undefined : portsOf(toNode, types);
  if (fromPorts === undefined || toPorts === undefined) return false;
  if (wire.from.output >= fromPorts.outputs.length) return false;
  return wire.to.input < toPorts.inputs.length || toPorts.multiInput !== undefined;
}

/**
 * Top-level positions moved to `corner`, keeping their relative layout;
 * positions inside subnets as they were.
 */
function placedLayout(input: PasteInput, renamed: ReadonlyMap<Path, Path>): Layout {
  const positions = input.fragment.positions;
  const origin = topLevelCorner(positions) ?? { x: 0, y: 0 };
  const layout: Record<Path, Point> = { ...input.layout };
  for (const [from, to] of renamed) {
    const position = positions[from];
    if (position === undefined) {
      // A position left behind by a deleted node of the same path must not place this one.
      delete layout[to];
      continue;
    }
    layout[to] =
      parentOf(from) === ROOT
        ? { x: input.corner.x + position.x - origin.x, y: input.corner.y + position.y - origin.y }
        : position;
  }
  return layout;
}
