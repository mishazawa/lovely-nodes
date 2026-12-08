import { declaredParms } from "./declared-parms.js";
import type { GraphNode } from "./graph.js";
import { getNodeType, type NodeTypeRegistry } from "./node-type.js";
import { resolveNodePath } from "./node-path.js";
import { ROOT, parentOf, type Path } from "./path.js";

/** A path one of a node's `node` parms holds (ADR 0030), and the node it names. */
export type HeldNodePath = {
  readonly parm: string;
  readonly value: string;
  /** The absolute node path, null when the path climbs above the root. Not checked to exist. */
  readonly target: Path | null;
};

/** A `node` parm naming a node: its holder (`path`, `parm`), its text and its target. */
export type IncomingNodePath = {
  readonly path: Path;
  readonly parm: string;
  readonly value: string;
  readonly target: Path;
};

/**
 * Which `node` parm names which node (ADR 0030), the sibling of the reference index
 * (`reference-index.ts`). Only plain, non-empty values of parms the node's type declares
 * `node` are read: an expression's references are the reference index's, and a node of
 * unknown type has no declared kinds. Lists follow the table's order of nodes, then each
 * node's order of parms.
 */
export type NodePathIndex = {
  /** The paths each node holds; nodes with none are absent. */
  readonly held: ReadonlyMap<Path, readonly HeldNodePath[]>;
  /** The paths naming this node or a node below it, keyed by that node and each ancestor, `/` included. */
  readonly into: ReadonlyMap<Path, readonly IncomingNodePath[]>;
};

type Nodes = Readonly<Record<Path, GraphNode>>;

// Like the reference index, cached by the node table's identity (a table is never
// changed in place), and then by the registry, which decides which parms are paths.
const cache = new WeakMap<Nodes, WeakMap<NodeTypeRegistry, NodePathIndex>>();

/** The node path index of `nodes` read with `types`, built on first use and cached. */
export function nodePathIndex(nodes: Nodes, types: NodeTypeRegistry): NodePathIndex {
  let byTypes = cache.get(nodes);
  if (byTypes === undefined) {
    byTypes = new WeakMap();
    cache.set(nodes, byTypes);
  }
  const cached = byTypes.get(types);
  if (cached !== undefined) return cached;
  const index = buildNodePathIndex(nodes, types);
  byTypes.set(types, index);
  return index;
}

/** The node paths the node at `path` holds, in its parm order. */
export function nodePathsHeldBy(nodes: Nodes, types: NodeTypeRegistry, path: Path): readonly HeldNodePath[] {
  return nodePathIndex(nodes, types).held.get(path) ?? [];
}

/** Every `node` parm naming the node at `path` or a node below it, whether or not those exist. */
export function nodePathsInto(nodes: Nodes, types: NodeTypeRegistry, path: Path): readonly IncomingNodePath[] {
  return nodePathIndex(nodes, types).into.get(path) ?? [];
}

function buildNodePathIndex(nodes: Nodes, types: NodeTypeRegistry): NodePathIndex {
  const held = new Map<Path, HeldNodePath[]>();
  const into = new Map<Path, IncomingNodePath[]>();
  for (const [path, node] of Object.entries(nodes)) {
    const nodeType = getNodeType(types, node.type);
    if (nodeType === undefined) continue;
    const nodeParms = new Set<string>();
    // Every parm the node stores, multiparm instances included (`obj2`).
    for (const { template } of declaredParms(nodeType, node.parms)) {
      if (template.type === "node") nodeParms.add(template.name);
    }
    if (nodeParms.size === 0) continue;
    const heldByNode: HeldNodePath[] = [];
    for (const [parm, value] of Object.entries(node.parms)) {
      if (!nodeParms.has(parm) || typeof value !== "string" || value === "") continue;
      const target = resolveNodePath(path, value);
      heldByNode.push({ parm, value, target });
      if (target !== null) addIncoming(into, { path, parm, value, target });
    }
    if (heldByNode.length > 0) held.set(path, heldByNode);
  }
  return { held, into };
}

/** Files `incoming` under its target node and every ancestor of it, the root included. */
function addIncoming(into: Map<Path, IncomingNodePath[]>, incoming: IncomingNodePath): void {
  let node = incoming.target;
  for (;;) {
    let list = into.get(node);
    if (list === undefined) {
      list = [];
      into.set(node, list);
    }
    list.push(incoming);
    if (node === ROOT) return;
    node = parentOf(node);
  }
}
