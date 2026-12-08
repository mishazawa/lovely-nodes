import { isExpression, type Graph, type GraphNode } from "./graph.js";
import { nodesIn } from "./network.js";
import { getNodeType, type BlockRole, type NodeTypeRegistry } from "./node-type.js";
import { resolveNodePath } from "./node-path.js";
import { parentOf, type Path } from "./path.js";
import type { BlockLinkProblem } from "./problem.js";
import { wiresFrom, wiresInto } from "./wires.js";

type Nodes = Readonly<Record<Path, GraphNode>>;

/**
 * A block (ADR 0030): one `end`, the one `begin` naming it and the `meta`s naming it,
 * all in one network. The body is every node the begin or a meta reaches along wires
 * that reaches the end, the begin, metas and end themselves excluded (a nested block's
 * members are in it). A meta need not reach the end (the body may read it by path): it
 * is listed all the same, and what it alone reaches is outside the body. `metas` and
 * `body` are sorted by path.
 */
export type Block = {
  readonly end: Path;
  readonly begin: Path;
  readonly metas: readonly Path[];
  readonly body: readonly Path[];
};

/** Where a begin's or meta's link parm `parm` leads: an end of its own network, or why not. */
export type BlockLink =
  | { readonly ok: true; readonly parm: string; readonly end: Path }
  | { readonly ok: false; readonly parm: string; readonly reason: BlockLinkProblem; readonly target: Path | null };

/** The block role of the node's type, undefined for a node of unknown type or no role. */
export function blockRoleOf(node: GraphNode | undefined, types: NodeTypeRegistry): BlockRole | undefined {
  if (node === undefined) return undefined;
  return getNodeType(types, node.type)?.block;
}

/**
 * The link of the `begin` or `meta` at `holder`, read in `nodes`; undefined when it is
 * neither. A link is a plain path (never an expression) naming an `end` in the holder's
 * own network. `target` is where a broken link resolves, null for an expression, an
 * empty link or one above the root.
 */
export function blockLinkOf(nodes: Nodes, types: NodeTypeRegistry, holder: Path): BlockLink | undefined {
  const role = blockRoleOf(Object.hasOwn(nodes, holder) ? nodes[holder] : undefined, types);
  if (role === undefined || role.role === "end") return undefined;
  const parm = role.link;
  const value = nodes[holder]?.parms[parm];
  if (isExpression(value)) return { ok: false, parm, reason: "expression", target: null };
  if (value === undefined || value === "") return { ok: false, parm, reason: "empty", target: null };
  const target = typeof value === "string" ? resolveNodePath(holder, value) : null;
  if (target === null || !Object.hasOwn(nodes, target)) return { ok: false, parm, reason: "no-node", target };
  if (blockRoleOf(nodes[target], types)?.role !== "end") return { ok: false, parm, reason: "not-end", target };
  if (parentOf(target) !== parentOf(holder)) return { ok: false, parm, reason: "other-network", target };
  return { ok: true, parm, end: target };
}

/**
 * The blocks of `network`, by end path: one per `end` that exactly one `begin` of the
 * network names. An end named by no begin or by several is left out (`validate` reports
 * it as `block-begin-count`), and so are begins and metas whose link is broken.
 */
export function blocksOf(graph: Graph, network: Path, types: NodeTypeRegistry): Block[] {
  const members = new Map<Path, { begins: Path[]; metas: Path[] }>();
  const children = nodesIn(graph, network);
  for (const path of children) {
    if (blockRoleOf(graph.nodes[path], types)?.role === "end") members.set(path, { begins: [], metas: [] });
  }
  for (const path of children) {
    const link = blockLinkOf(graph.nodes, types, path);
    if (link === undefined || !link.ok) continue;
    const entry = members.get(link.end);
    if (entry === undefined) continue;
    if (blockRoleOf(graph.nodes[path], types)?.role === "begin") entry.begins.push(path);
    else entry.metas.push(path);
  }

  const blocks: Block[] = [];
  for (const [end, { begins, metas }] of members) {
    const begin = begins[0];
    if (begin === undefined || begins.length > 1) continue;
    blocks.push({ end, begin, metas, body: bodyOf(graph, [begin, ...metas], end) });
  }
  return blocks;
}

/**
 * The first `begin` or `meta` of `network` (by path) that would end up in another
 * network than its `end` if the nodes in `moving` left it together: one of the two
 * moves and the other stays. Undefined when every block stays whole. Broken links are
 * not looked at.
 */
export function blockSplitBy(
  graph: Graph,
  types: NodeTypeRegistry,
  network: Path,
  moving: ReadonlySet<Path>,
): { readonly path: Path; readonly end: Path } | undefined {
  for (const path of nodesIn(graph, network)) {
    const link = blockLinkOf(graph.nodes, types, path);
    if (link === undefined || !link.ok) continue;
    if (moving.has(path) !== moving.has(link.end)) return { path, end: link.end };
  }
  return undefined;
}

/** The nodes `starts` reach that reach `end`, the starts and the end excluded, sorted. */
function bodyOf(graph: Graph, starts: readonly Path[], end: Path): Path[] {
  const downstream = walk(starts, (path) => wiresFrom(graph.wires, path).map((wire) => wire.to.node));
  const upstream = walk([end], (path) => wiresInto(graph.wires, path).map((wire) => wire.from.node));
  const excluded = new Set<Path>([...starts, end]);
  const body: Path[] = [];
  for (const path of downstream) {
    if (upstream.has(path) && !excluded.has(path)) body.push(path);
  }
  return body.sort();
}

/** Every node reachable from `starts` through `next`, the starts included. */
function walk(starts: readonly Path[], next: (path: Path) => readonly Path[]): Set<Path> {
  const seen = new Set<Path>(starts);
  const pending = [...starts];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) break;
    for (const neighbour of next(current)) {
      if (seen.has(neighbour)) continue;
      seen.add(neighbour);
      pending.push(neighbour);
    }
  }
  return seen;
}
