import type { Command } from "./command.js";
import type { GraphEvent } from "./event.js";
import { isExpression, type GraphNode, type ParmValue } from "./graph.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { rewriteNodePath } from "./node-path.js";
import { nodePathIndex, nodePathsInto } from "./node-path-index.js";
import { movedPath, type Path } from "./path.js";
import { referenceIndex, referencesInto } from "./reference-index.js";
import type { Rename } from "./rekey-subtree.js";
import { rewriteReferences } from "./rewrite-references.js";

type Nodes = Readonly<Record<Path, GraphNode>>;

type RewrittenParm = {
  readonly holderFrom: Path;
  readonly holderTo: Path;
  readonly parm: string;
  readonly previous: ParmValue;
  readonly value: ParmValue;
};

export type RewrittenReferences = {
  /** `rekeyed` with every rewritten parm replaced. */
  readonly nodes: Record<Path, GraphNode>;
  /** One `parm:changed` per rewritten parm, at its new path, sorted by path then parm. */
  readonly events: GraphEvent[];
  /** One `parm/set` per rewritten parm with its old text, at its old path, in the same order. */
  readonly inverse: Command[];
};

/**
 * After the node at `from` and its subtree moved to `to` (rename or reparent), rewrites
 * the parm references that the move affects (ADR 0023): every expression referring into
 * the moved subtree and every expression held inside it; and likewise the paths of
 * `node` parms (ADR 0030), plain values of parms `types` declares `node`. `oldNodes` is
 * the node table before the move, `rekeyed` the one after re-keying. Only parms whose
 * text changes are rewritten; the inverse sets the old text back rather than rewriting
 * back, so non-normalised paths return byte for byte.
 */
export function rewriteMovedReferences(
  oldNodes: Nodes,
  rekeyed: Record<Path, GraphNode>,
  from: Path,
  to: Path,
  renames: readonly Rename[],
  types: NodeTypeRegistry,
): RewrittenReferences {
  const moved = new Map<Path, Path>([[from, to]]);
  const nodes: Record<Path, GraphNode> = { ...rekeyed };
  const rewritten: RewrittenParm[] = [];

  const rewrite = (holder: Path, parm: string, previous: ParmValue, value: ParmValue): void => {
    const holderTo = movedPath(holder, from, to);
    const node = nodes[holderTo];
    if (node === undefined) return;
    nodes[holderTo] = { ...node, parms: { ...node.parms, [parm]: value } };
    rewritten.push({ holderFrom: holder, holderTo, parm, previous, value });
  };

  for (const { holder, parm } of affectedParms(oldNodes, from, renames)) {
    const value = oldNodes[holder]?.parms[parm];
    if (value === undefined || !isExpression(value)) continue;
    const text = rewriteReferences(value.expr, { holderFrom: holder, holderTo: movedPath(holder, from, to), moved });
    if (text !== value.expr) rewrite(holder, parm, value, { expr: text });
  }
  for (const { holder, parm, value } of affectedNodePaths(oldNodes, types, from, renames)) {
    const path = rewriteNodePath(value, { holderFrom: holder, holderTo: movedPath(holder, from, to), moved });
    if (path !== value) rewrite(holder, parm, value, path);
  }

  rewritten.sort((a, b) => compareText(a.holderTo, b.holderTo) || compareText(a.parm, b.parm));
  const events: GraphEvent[] = [];
  const inverse: Command[] = [];
  for (const change of rewritten) {
    events.push({
      type: "parm:changed",
      path: change.holderTo,
      parm: change.parm,
      value: change.value,
      previous: change.previous,
    });
    inverse.push({ type: "parm/set", path: change.holderFrom, parm: change.parm, value: change.previous });
  }
  return { nodes, events, inverse };
}

/** Parms holding a reference into the subtree at `from`, then the parms with references held inside it; each once. */
function affectedParms(oldNodes: Nodes, from: Path, renames: readonly Rename[]): { holder: Path; parm: string }[] {
  const seen = new Set<string>();
  const parms: { holder: Path; parm: string }[] = [];
  const add = (holder: Path, parm: string): void => {
    const key = `${holder}\n${parm}`;
    if (seen.has(key)) return;
    seen.add(key);
    parms.push({ holder, parm });
  };

  for (const incoming of referencesInto(oldNodes, from)) add(incoming.path, incoming.parm);
  const held = referenceIndex(oldNodes).held;
  for (const rename of renames) {
    const byParm = held.get(rename.from);
    if (byParm === undefined) continue;
    for (const parm of byParm.keys()) add(rename.from, parm);
  }
  return parms;
}

/** `node` parms naming a node in the subtree at `from`, then those held inside it; each once. */
function affectedNodePaths(
  oldNodes: Nodes,
  types: NodeTypeRegistry,
  from: Path,
  renames: readonly Rename[],
): { holder: Path; parm: string; value: string }[] {
  const seen = new Set<string>();
  const parms: { holder: Path; parm: string; value: string }[] = [];
  const add = (holder: Path, parm: string, value: string): void => {
    const key = `${holder}\n${parm}`;
    if (seen.has(key)) return;
    seen.add(key);
    parms.push({ holder, parm, value });
  };

  for (const incoming of nodePathsInto(oldNodes, types, from)) add(incoming.path, incoming.parm, incoming.value);
  const held = nodePathIndex(oldNodes, types).held;
  for (const rename of renames) {
    for (const entry of held.get(rename.from) ?? []) add(rename.from, entry.parm, entry.value);
  }
  return parms;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
