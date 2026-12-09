// The blocks of For-Each loops as the cook sees them (ADR 0021): the same structure
// lovely-nodes' `blocksOf` gives (its ADR 0030), read through the operations'
// declarations instead of a node type registry, which the cook does not have.
import { parentOf, resolveNodePath, wiresFrom, wiresInto, type Graph, type Path } from "@lovely-nodes/core";
import type { BlockRoleDeclaration } from "../operations/index.js";
import type { OperationLookup } from "./operationLookup.js";

export type CookBlock = {
  readonly end: Path;
  readonly begin: Path;
  readonly metas: ReadonlySet<Path>;
  /** Every node the begin or a meta reaches along wires that reaches the end; begin, metas and end left out. */
  readonly body: ReadonlySet<Path>;
};

export function blockRoleAt(graph: Graph, path: Path, operationOf: OperationLookup): BlockRoleDeclaration | undefined {
  const node = graph.nodes[path];
  return node === undefined ? undefined : operationOf(node.type)?.declaration.block;
}

/** The end a begin or meta names with its link parm, or why it names none. A link is a plain path, never an expression. */
export function linkedEnd(graph: Graph, holder: Path, operationOf: OperationLookup): { readonly end: Path } | { readonly problem: string } {
  const role = blockRoleAt(graph, holder, operationOf);
  if (role === undefined || role.role === "end") return { problem: `${holder} is not a block begin` };
  const value = graph.nodes[holder]?.parms[role.link];
  if (typeof value !== "string" || value === "") return { problem: "Block Path is empty: name the loop's Block End" };
  const target = resolveNodePath(holder, value);
  if (target === null || graph.nodes[target] === undefined) return { problem: `Block Path '${value}' names no node` };
  if (blockRoleAt(graph, target, operationOf)?.role !== "end") return { problem: `Block Path '${value}' names no Block End` };
  if (parentOf(target) !== parentOf(holder)) return { problem: `Block Path '${value}' names a Block End in another network` };
  return { end: target };
}

/** The block `end` closes: its one begin, its metas and its body; a problem when no begin or several name it. */
export function blockOf(graph: Graph, end: Path, operationOf: OperationLookup): CookBlock | { readonly problem: string } {
  const begins: Path[] = [];
  const metas: Path[] = [];
  const network = parentOf(end);
  for (const path of Object.keys(graph.nodes)) {
    if (parentOf(path) !== network) continue;
    const role = blockRoleAt(graph, path, operationOf);
    if (role === undefined || role.role === "end") continue;
    const link = linkedEnd(graph, path, operationOf);
    if (!("end" in link) || link.end !== end) continue;
    if (role.role === "begin") begins.push(path);
    else metas.push(path);
  }
  const begin = begins[0];
  if (begin === undefined) return { problem: "no Block Begin names this Block End" };
  if (begins.length > 1) return { problem: `several Block Begins name this Block End: ${begins.join(", ")}` };
  return { end, begin, metas: new Set(metas), body: bodyOf(graph, [begin, ...metas], end) };
}

function bodyOf(graph: Graph, starts: readonly Path[], end: Path): Set<Path> {
  const downstream = reach(starts, (path) => wiresFrom(graph.wires, path).map((wire) => wire.to.node));
  const upstream = reach([end], (path) => wiresInto(graph.wires, path).map((wire) => wire.from.node));
  const body = new Set<Path>();
  for (const path of downstream) if (upstream.has(path) && path !== end && !starts.includes(path)) body.add(path);
  return body;
}

function reach(starts: readonly Path[], next: (path: Path) => readonly Path[]): Set<Path> {
  const seen = new Set(starts);
  const pending = [...starts];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    for (const neighbour of next(current)) {
      if (seen.has(neighbour)) continue;
      seen.add(neighbour);
      pending.push(neighbour);
    }
  }
  return seen;
}
