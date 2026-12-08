import { outOfHardRange, outOfRangeFields } from "./hard-range.js";
import { blockLinkOf, blockRoleOf } from "./blocks.js";
import { declaredParm } from "./declared-parms.js";
import { effectiveSource, forwardedSource } from "./effective-source.js";
import { isExpression, type Graph, type GraphNode, type OutputRef } from "./graph.js";
import { getNodeType, holdsValue, type InputPort, type NodeType, type NodeTypeRegistry, type PortType } from "./node-type.js";
import { inputPortAt, multiWireCount } from "./multi-input.js";
import { resolveNodePath } from "./node-path.js";
import { parentOf, ROOT, type Path } from "./path.js";
import { portsOf, type NodePorts } from "./ports.js";
import type { Problem } from "./problem.js";
import { referenceCycles } from "./reference-cycles.js";
import { referenceIndex } from "./reference-index.js";
import { referenceTargetPath } from "./resolve-reference-path.js";
import { isSubnet, isSubnetBoundary, subnetPortCounts, SUBNET_INPUT_TYPE, subnetOutputNode } from "./subnet.js";
import { displayHolder } from "./display.js";
import { reaches, wiresFrom, wiresInto } from "./wires.js";

/** Whether an input takes an output of `portType`; `*` accepts anything. */
export function acceptsPortType(input: InputPort, portType: PortType): boolean {
  return input.accepts.includes("*") || input.accepts.includes(portType);
}

export type ValidateOptions = {
  /**
   * The node table parm references, `node` parm paths and block links are resolved
   * against; `graph.nodes` by default. An adapter validating part of a graph (a
   * compile's upstream) passes the whole graph's, so a reference or path out of the part
   * is not broken and a cycle through the rest is found.
   */
  readonly references?: Readonly<Record<Path, GraphNode>>;
};

/**
 * Every problem in the graph, ordered by node path. Pure: types never block an
 * edit, so this is where mismatches and missing pieces are found (ADR 0004).
 */
export function validate(graph: Graph, types: NodeTypeRegistry, options: ValidateOptions = {}): Problem[] {
  const references = options.references ?? graph.nodes;
  const problems: Problem[] = [];
  const beginCounts = countBegins(graph, types, references);
  const paths = Object.keys(graph.nodes).sort();
  for (const path of paths) {
    const node = graph.nodes[path];
    if (node === undefined) continue;
    const nodeType = getNodeType(types, node.type);
    if (nodeType === undefined) {
      problems.push({ type: "unknown-node-type", path, nodeType: node.type });
      // References need no type registry (ADR 0023), so they are checked on any node.
      problems.push(...referenceProblems(references, path));
      continue;
    }
    problems.push(...parmProblems(references, path, node, nodeType));
    problems.push(...referenceProblems(references, path));
    problems.push(...blockProblems(graph, types, references, beginCounts, path, nodeType));
    problems.push(...networkProblems(graph, path, node));
    const ports = portsOf(node, types);
    if (ports === undefined) continue;
    problems.push(...portRangeProblems(graph, path, ports));
    // A bypassed node is a pass-through (ADR 0016): what it receives is not checked
    // against its own ports; its consumers are checked against what it forwards, and a
    // consumer that ends up with nothing reports the empty input.
    if (node.flags.bypass === true) continue;
    problems.push(...portTypeProblems(graph, types, path, ports));
    problems.push(...emptyInputProblems(graph, path, ports));
    if (isSubnet(node)) problems.push(...missingSubnetOutputProblems(graph, path));
  }
  return problems;
}

function parmProblems(nodes: Readonly<Record<Path, GraphNode>>, path: Path, node: GraphNode, nodeType: NodeType): Problem[] {
  const problems: Problem[] = [];
  // A block link is checked as one (`block-link`), not as a plain path.
  const link = nodeType.block !== undefined && nodeType.block.role !== "end" ? nodeType.block.link : undefined;
  for (const [parm, value] of Object.entries(node.parms)) {
    const template = declaredParm(nodeType, node.parms, parm)?.template;
    if (template === undefined) {
      problems.push({ type: "undeclared-parm", path, parm });
      continue;
    }
    // An expression's value is the adapter's business (ADR 0023): nothing to check here.
    if (isExpression(value)) continue;
    if (holdsValue(template) && typeof value === "number" && outOfHardRange(template, value)) {
      problems.push({ type: "parm-out-of-range", path, ...outOfRangeFields(template, value) });
      continue;
    }
    if (template.type === "node" && parm !== link && typeof value === "string" && value !== "") {
      const target = resolveNodePath(path, value);
      if (target === null) problems.push({ type: "broken-node-path", path, parm, value, target, reason: "above-root" });
      else if (!Object.hasOwn(nodes, target)) problems.push({ type: "broken-node-path", path, parm, value, target, reason: "no-node" });
      continue;
    }
    if (template.type !== "menu") continue;
    const menuItems = template.menuItems ?? [];
    if (typeof value !== "string" || !menuItems.includes(value)) {
      problems.push({ type: "invalid-menu-token", path, parm, value, menuItems });
    }
  }
  return problems;
}

/**
 * The reference problems of the node at `path`, read against `nodes` (ADR 0023): per parm
 * in the node's parm order, each broken reference in text order, then the parm's cycle.
 * A target parm exists when its node holds it; the type registry is not asked.
 */
function referenceProblems(nodes: Readonly<Record<Path, GraphNode>>, path: Path): Problem[] {
  const held = referenceIndex(nodes).held.get(path);
  if (held === undefined) return [];
  const cycles = referenceCycles(nodes).get(path);
  const problems: Problem[] = [];
  for (const [parm, references] of held) {
    for (const { reference, target } of references) {
      if (target === null) {
        problems.push({ type: "broken-reference", path, parm, reference: reference.path, target: null, reason: "above-root" });
        continue;
      }
      const targetNode = Object.hasOwn(nodes, target.node) ? nodes[target.node] : undefined;
      const reason = targetNode === undefined ? "no-node" : Object.hasOwn(targetNode.parms, target.parm) ? undefined : "no-parm";
      if (reason === undefined) continue;
      problems.push({ type: "broken-reference", path, parm, reference: reference.path, target: referenceTargetPath(target), reason });
    }
    const cycle = cycles?.get(parm);
    if (cycle !== undefined) problems.push({ type: "reference-cycle", path, parm, cycle });
  }
  return problems;
}

/**
 * How many `begin`s of the graph name each `end` of their own network (ADR 0030), links
 * read in `nodes`.
 */
function countBegins(graph: Graph, types: NodeTypeRegistry, nodes: Readonly<Record<Path, GraphNode>>): Map<Path, number> {
  const counts = new Map<Path, number>();
  for (const path of Object.keys(graph.nodes)) {
    if (blockRoleOf(graph.nodes[path], types)?.role !== "begin") continue;
    const link = blockLinkOf(nodes, types, path);
    if (link?.ok === true) counts.set(link.end, (counts.get(link.end) ?? 0) + 1);
  }
  return counts;
}

/**
 * The block problems of the node at `path` (ADR 0030): on an `end`, the number of
 * begins naming it when it is not one; on a `begin` or `meta`, a link that names no end
 * of its network; on a `begin`, else an end it does not reach along wires (a meta may
 * stay unwired: the body reads it by path). The order is checked only against an end
 * in `graph` itself: one only in `nodes` is outside the part validated.
 */
function blockProblems(
  graph: Graph,
  types: NodeTypeRegistry,
  nodes: Readonly<Record<Path, GraphNode>>,
  beginCounts: ReadonlyMap<Path, number>,
  path: Path,
  nodeType: NodeType,
): Problem[] {
  if (nodeType.block === undefined) return [];
  if (nodeType.block.role === "end") {
    const count = beginCounts.get(path) ?? 0;
    return count === 1 ? [] : [{ type: "block-begin-count", path, count }];
  }
  const link = blockLinkOf(nodes, types, path);
  if (link === undefined) return [];
  if (!link.ok) return [{ type: "block-link", path, parm: link.parm, target: link.target, reason: link.reason }];
  if (nodeType.block.role !== "begin") return [];
  if (Object.hasOwn(graph.nodes, link.end) && !reaches(graph.wires, path, link.end)) {
    return [{ type: "block-order", path, end: link.end }];
  }
  return [];
}

/**
 * A node must live in the root or a subnet; a `subnet_input` or `subnet_output` only in
 * a subnet, naming one of its ports (1-based).
 */
function networkProblems(graph: Graph, path: Path, node: GraphNode): Problem[] {
  const parent = parentOf(path);
  const parentNode = graph.nodes[parent];
  if (parent !== ROOT && !isSubnet(parentNode)) return [{ type: "parent-not-subnet", path, parent }];
  if (!isSubnetBoundary(node)) return [];
  if (parentNode === undefined) return [{ type: "outside-subnet", path }];

  const counts = subnetPortCounts(parentNode.parms);
  const parm = node.type === SUBNET_INPUT_TYPE ? "input" : "output";
  const count = parm === "input" ? counts.inputs : counts.outputs;
  const value = node.parms[parm];
  if (isExpression(value)) return [];
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= count) return [];
  return [{ type: "subnet-port-out-of-range", path, parm, value: value ?? null, count }];
}

/**
 * Subnet outputs something consumes outside while no `subnet_output` stands for them;
 * output 0 (shown as 1) falls back to the inner display node, so it is missing only in
 * an empty subnet.
 */
function missingSubnetOutputProblems(graph: Graph, path: Path): Problem[] {
  const consumed = new Set<number>();
  for (const wire of wiresFrom(graph.wires, path)) consumed.add(wire.from.output);
  const problems: Problem[] = [];
  for (const output of [...consumed].sort((a, b) => a - b)) {
    if (subnetOutputNode(graph, path, output) !== undefined) continue;
    if (output === 0 && displayHolder(graph, path) !== undefined) continue;
    problems.push({ type: "missing-subnet-output", path, output });
  }
  return problems;
}

/** Wires into or out of this node at a port index it does not have. */
function portRangeProblems(graph: Graph, path: Path, ports: NodePorts): Problem[] {
  const problems: Problem[] = [];
  for (const wire of wiresInto(graph.wires, path)) {
    if (inputPortAt(ports, wire.to.input) === undefined) {
      problems.push({ type: "port-out-of-range", path, port: "input", index: wire.to.input });
    }
  }
  for (const wire of wiresFrom(graph.wires, path)) {
    if (wire.from.output >= ports.outputs.length) {
      problems.push({ type: "port-out-of-range", path, port: "output", index: wire.from.output });
    }
  }
  return problems;
}

/** Wires into this node whose source's declared output type the input does not accept. */
function portTypeProblems(graph: Graph, types: NodeTypeRegistry, path: Path, ports: NodePorts): Problem[] {
  const problems: Problem[] = [];
  for (const wire of wiresInto(graph.wires, path)) {
    const input = inputPortAt(ports, wire.to.input);
    const portType = outputTypeOf(graph, types, wire.from);
    if (input === undefined || portType === undefined) continue;
    if (!acceptsPortType(input, portType)) {
      problems.push({
        type: "port-type-mismatch",
        path,
        input: wire.to.input,
        from: wire.from,
        portType,
        accepts: input.accepts,
      });
    }
  }
  return problems;
}

/**
 * Required fixed inputs (the first `minInputs`, all by default) that receive nothing,
 * either unwired or fed by a bypassed node that forwards an empty input 0; and a
 * multi-input with fewer than `min` wires that receive something.
 */
function emptyInputProblems(graph: Graph, path: Path, ports: NodePorts): Problem[] {
  const problems: Problem[] = [];
  const required = Math.min(ports.minInputs ?? ports.inputs.length, ports.inputs.length);
  for (let input = 0; input < required; input++) {
    if (effectiveSource(graph, { node: path, input }) === undefined) {
      problems.push({ type: "empty-input", path, input });
    }
  }
  const min = ports.multiInput?.min ?? 0;
  if (min > 0) {
    const first = ports.inputs.length;
    const end = first + multiWireCount(graph.wires, path, first);
    let count = 0;
    for (let input = first; input < end; input++) {
      if (effectiveSource(graph, { node: path, input }) !== undefined) count++;
    }
    if (count < min) problems.push({ type: "too-few-inputs", path, min, count });
  }
  return problems;
}

/**
 * The type a consumer of an output really receives: the declared type of the output it
 * stands for once subnet boundaries, dots, bypassed nodes and the `*` outputs of block
 * begins and ends are passed through (ADR 0012, 0016, 0029); undefined when its node, type or port is unknown or the way leads to nothing.
 */
function outputTypeOf(graph: Graph, types: NodeTypeRegistry, start: OutputRef): PortType | undefined {
  const ref = forwardedSource(graph, start, types);
  if (ref === undefined) return undefined;
  const node = graph.nodes[ref.node];
  if (node === undefined) return undefined;
  return portsOf(node, types)?.outputs[ref.output]?.type;
}
