import { isExpression, type GraphNode } from "./graph.js";
import { findReferences, type ParmReference } from "./parm-reference.js";
import { ROOT, parentOf, type Path } from "./path.js";
import { resolveReferencePath, type ReferenceTarget } from "./resolve-reference-path.js";

/** One reference held by a parm: as written (span and path) and where it points. */
export type HeldReference = {
  readonly reference: ParmReference;
  /** The absolute target, null when the path climbs above the root. Not checked to exist. */
  readonly target: ReferenceTarget | null;
};

/** One reference into a node: the parm holding it (`path`, `parm`), as written, and its target. */
export type IncomingReference = {
  readonly path: Path;
  readonly parm: string;
  readonly reference: ParmReference;
  readonly target: ReferenceTarget;
};

/**
 * Who references whom (ADR 0023), derived from a node table. Only expressions are read;
 * plain values hold no references. Lists follow the table's order of nodes, then each
 * node's order of parms, then text order.
 */
export type ReferenceIndex = {
  /** The references each parm holds, by holder node path then parm name; parms with none are absent. */
  readonly held: ReadonlyMap<Path, ReadonlyMap<string, readonly HeldReference[]>>;
  /**
   * The references whose target node is this node or below it, keyed by the target node
   * and by each of its ancestors, `/` included. References above the root are absent.
   */
  readonly into: ReadonlyMap<Path, readonly IncomingReference[]>;
};

type Nodes = Readonly<Record<Path, GraphNode>>;

// Node tables in a graph are never mutated once built (updates make new tables), so an
// index stays valid for as long as its table lives.
const cache = new WeakMap<Nodes, ReferenceIndex>();

/** The reference index of `nodes`, built on first use and cached by the table's identity. */
export function referenceIndex(nodes: Nodes): ReferenceIndex {
  const cached = cache.get(nodes);
  if (cached !== undefined) return cached;
  const index = buildReferenceIndex(nodes);
  cache.set(nodes, index);
  return index;
}

/** The references the parm `parm` of the node at `path` holds, in text order. */
export function referencesHeldBy(nodes: Nodes, path: Path, parm: string): readonly HeldReference[] {
  return referenceIndex(nodes).held.get(path)?.get(parm) ?? [];
}

/** Every reference pointing at the node at `path` or a node below it, whether or not those exist. */
export function referencesInto(nodes: Nodes, path: Path): readonly IncomingReference[] {
  return referenceIndex(nodes).into.get(path) ?? [];
}

function buildReferenceIndex(nodes: Nodes): ReferenceIndex {
  const held = new Map<Path, Map<string, HeldReference[]>>();
  const into = new Map<Path, IncomingReference[]>();
  for (const [path, node] of Object.entries(nodes)) {
    for (const [parm, value] of Object.entries(node.parms)) {
      if (!isExpression(value)) continue;
      const references = findReferences(value.expr);
      if (references.length === 0) continue;
      const heldByParm: HeldReference[] = [];
      for (const reference of references) {
        const target = resolveReferencePath(path, reference.path);
        heldByParm.push({ reference, target });
        if (target !== null) addIncoming(into, { path, parm, reference, target });
      }
      let heldByNode = held.get(path);
      if (heldByNode === undefined) {
        heldByNode = new Map();
        held.set(path, heldByNode);
      }
      heldByNode.set(parm, heldByParm);
    }
  }
  return { held, into };
}

/** Files `incoming` under its target node and every ancestor of it, the root included. */
function addIncoming(into: Map<Path, IncomingReference[]>, incoming: IncomingReference): void {
  let node = incoming.target.node;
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
