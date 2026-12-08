import type { Command, MultiparmInsert, MultiparmRemove } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { instanceIndex, instanceParms, multiparmCount, multiparmNamed, renumberedName } from "./declared-parms.js";
import type { GraphEvent } from "./event.js";
import { isExpression, type Graph, type GraphNode, type ParmValue } from "./graph.js";
import { getNodeType, holdsValue, type MultiParmTemplate, type NodeTypeRegistry } from "./node-type.js";
import { findReferences } from "./parm-reference.js";
import type { Path } from "./path.js";
import { referencesInto } from "./reference-index.js";
import { resolveReferencePath } from "./resolve-reference-path.js";

/**
 * `multiparm/insert` (ADR 0029): a new instance at `index` with defaults; the
 * instances from `index` on move one number up, with the references to their parms.
 */
export function insertInstance(graph: Graph, command: MultiparmInsert, types: NodeTypeRegistry): CommandResult {
  const found = multiparmAt(graph, command, types);
  if (!found.ok) return found.refusal;
  const { node, multi, count } = found;
  const { path, parm, index } = command;
  if (!Number.isInteger(index) || index < 1 || index > count + 1) {
    return refuse({ type: "instance-out-of-range", path, parm, index, count });
  }
  // From instance `index` on, each takes the next number; then `index` gets defaults.
  const renumber = (old: number): number | null => (old >= index && old <= count ? old + 1 : null);
  const parms = relaidParms(node, multi, count, count + 1, renumber);
  for (const added of instanceParms(multi, index)) {
    if (holdsValue(added.template)) parms[added.template.name] = added.template.default;
  }
  return renumbered(graph, command, multi, count, count + 1, parms, renumber);
}

/**
 * `multiparm/remove` (ADR 0029): instance `index` goes; the instances after it move
 * one number down, with the references to their parms. A reference to a parm of
 * the removed instance is renumbered to instance 0, which never exists, so it is
 * reported broken instead of silently reading the instance that takes its number.
 */
export function removeInstance(graph: Graph, command: MultiparmRemove, types: NodeTypeRegistry): CommandResult {
  const found = multiparmAt(graph, command, types);
  if (!found.ok) return found.refusal;
  const { node, multi, count } = found;
  const { path, parm, index } = command;
  if (!Number.isInteger(index) || index < 1 || index > count) {
    return refuse({ type: "instance-out-of-range", path, parm, index, count });
  }
  const renumber = (old: number): number | null => {
    if (old === index) return 0;
    return old > index && old <= count ? old - 1 : null;
  };
  const parms = relaidParms(node, multi, count, count - 1, renumber);
  return renumbered(graph, command, multi, count, count - 1, parms, renumber);
}

/** The multiparm a command names, or the refusal when there is none. */
type Found =
  | { readonly ok: true; readonly node: GraphNode; readonly multi: MultiParmTemplate; readonly count: number }
  | { readonly ok: false; readonly refusal: CommandResult };

function multiparmAt(graph: Graph, command: MultiparmInsert | MultiparmRemove, types: NodeTypeRegistry): Found {
  const { path, parm } = command;
  const node = graph.nodes[path];
  if (node === undefined) return { ok: false, refusal: refuse({ type: "path-not-found", path }) };
  const nodeType = getNodeType(types, node.type);
  if (nodeType === undefined) return { ok: false, refusal: refuse({ type: "unknown-node-type", nodeType: node.type }) };
  const multi = multiparmNamed(nodeType, parm);
  if (multi === undefined) return { ok: false, refusal: refuse({ type: "not-a-multiparm", path, parm }) };
  return { ok: true, node, multi, count: multiparmCount(multi, node.parms) };
}

/**
 * The node's parms with the instances renumbered: every instance parm of
 * `multi` up to `count` is taken out and put back under its new number (none
 * for a removed instance, renumbered to 0), and the count set to `newCount`.
 */
function relaidParms(
  node: GraphNode,
  multi: MultiParmTemplate,
  count: number,
  newCount: number,
  renumber: (old: number) => number | null,
): Record<string, ParmValue> {
  const parms: Record<string, ParmValue> = { ...node.parms, [multi.name]: newCount };
  const moved: [string, ParmValue][] = [];
  for (let old = 1; old <= count; old++) {
    const to = renumber(old);
    if (to === null) continue;
    for (const declared of instanceParms(multi, old)) {
      const name = declared.template.name;
      const value = parms[name];
      delete parms[name];
      if (value === undefined || to === 0) continue;
      const newName = renumberedName(multi, name, to);
      if (newName !== null) moved.push([newName, value]);
    }
  }
  for (const [name, value] of moved) parms[name] = value;
  return parms;
}

/**
 * The result of an insert or remove once the node's parms are relaid: every
 * reference in the graph to a renumbered instance parm of the node follows it
 * (one `parm:changed` each, after the count's). The inverse is plain `parm/set`s,
 * so undo never renumbers: the count back (which adds or drops instances at the
 * end), every instance parm of the old instances back to its old value, then
 * every other rewritten parm back to its old text.
 */
function renumbered(
  graph: Graph,
  command: MultiparmInsert | MultiparmRemove,
  multi: MultiParmTemplate,
  count: number,
  newCount: number,
  parms: Record<string, ParmValue>,
  renumber: (old: number) => number | null,
): CommandResult {
  const { path } = command;
  const node = graph.nodes[path];
  if (node === undefined) return refuse({ type: "path-not-found", path });
  const relaid: Graph = { nodes: { ...graph.nodes, [path]: { ...node, parms } }, wires: graph.wires };

  const nodes = { ...relaid.nodes };
  const events: GraphEvent[] = [{ type: "parm:changed", path, parm: multi.name, value: newCount, previous: count }];
  const restoreTexts: Command[] = [];
  // Holders as they are after relaying (an instance parm of the node may itself hold a reference).
  const holders = new Map<string, { path: Path; parm: string }>();
  for (const incoming of referencesInto(relaid.nodes, path)) {
    if (incoming.target?.node !== path) continue;
    holders.set(`${incoming.path}\u0000${incoming.parm}`, { path: incoming.path, parm: incoming.parm });
  }
  for (const holder of holders.values()) {
    const holderNode = nodes[holder.path];
    const value = holderNode?.parms[holder.parm];
    if (holderNode === undefined || value === undefined || !isExpression(value)) continue;
    const text = renumberReferences(value.expr, holder.path, path, multi, renumber);
    if (text === value.expr) continue;
    nodes[holder.path] = { ...holderNode, parms: { ...holderNode.parms, [holder.parm]: { expr: text } } };
    events.push({ type: "parm:changed", path: holder.path, parm: holder.parm, value: { expr: text }, previous: value });
    if (!isInstanceParmOf(holder, path, multi, count)) {
      restoreTexts.push({ type: "parm/set", path: holder.path, parm: holder.parm, value });
    }
  }

  const inverse: Command[] = [{ type: "parm/set", path, parm: multi.name, value: count }];
  for (let old = 1; old <= count; old++) {
    for (const declared of instanceParms(multi, old)) {
      const value = node.parms[declared.template.name];
      if (value !== undefined && holdsValue(declared.template)) {
        inverse.push({ type: "parm/set", path, parm: declared.template.name, value });
      }
    }
  }
  inverse.push(...restoreTexts);
  return { ok: true, graph: { nodes, wires: graph.wires }, inverse, events };
}

/**
 * Whether `holder` is an instance parm of `multi` on the node at `path`, of an
 * instance the inverse sets back (up to `count + 1`, the larger of the counts).
 */
function isInstanceParmOf(holder: { path: Path; parm: string }, path: Path, multi: MultiParmTemplate, count: number): boolean {
  if (holder.path !== path) return false;
  const index = instanceIndex(multi, holder.parm);
  return index !== null && index <= count + 1;
}

/**
 * `text` with each reference that resolves (from `holder`) to an instance parm
 * of `multi` on the node at `node` renumbered by `renumber`; only the parm name
 * at the end of its path changes, everything else stays as written.
 */
function renumberReferences(
  text: string,
  holder: Path,
  node: Path,
  multi: MultiParmTemplate,
  renumber: (old: number) => number | null,
): string {
  let result = "";
  let copiedUpTo = 0;
  for (const reference of findReferences(text)) {
    const target = resolveReferencePath(holder, reference.path);
    if (target === null || target.node !== node) continue;
    const index = instanceIndex(multi, target.parm);
    if (index === null) continue;
    const to = renumber(index);
    if (to === null) continue;
    const newParm = renumberedName(multi, target.parm, to);
    if (newParm === null) continue;
    const slash = reference.path.lastIndexOf("/");
    const path = reference.path.slice(0, slash + 1) + newParm;
    // Only whitespace stands between `(ch` and the path, so its first occurrence is it.
    const pathStart = text.indexOf(reference.path, reference.start + "(ch".length);
    result += text.slice(copiedUpTo, pathStart) + path;
    copiedUpTo = pathStart + reference.path.length;
  }
  return result + text.slice(copiedUpTo);
}

