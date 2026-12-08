import { blockSplitBy } from "./blocks.js";
import type { Command } from "./command.js";
import { displayHolder } from "./display.js";
import type { Graph, OutputRef, Wire } from "./graph.js";
import { baseNameOfType, freeName } from "./naming.js";
import { nodesIn } from "./network.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { childPath, nameOf, parentOf, type Path } from "./path.js";
import { planFailed, type PlanResult } from "./plan-result.js";
import { disconnectCommands, reconnectCommands, type Rewire } from "./rewire.js";
import {
  MIN_SUBNET_INPUTS,
  MIN_SUBNET_OUTPUTS,
  SUBNET_INPUT_TYPE,
  SUBNET_OUTPUT_TYPE,
  SUBNET_TYPE,
  isSubnetBoundary,
} from "./subnet.js";
import { wiresFrom } from "./wires.js";

export type CollapseOptions = {
  /**
   * Orders outputs left to right, as the editor lays them out: outer sources get subnet
   * inputs, and outputs of the selection read outside get subnet outputs, in this order.
   * Defaults to path, then output index.
   */
  readonly compareSources?: (a: OutputRef, b: OutputRef) => number;
};

/** `subnet`: the path the new subnet will have. */
export type CollapseResult = PlanResult<{ readonly subnet: Path }>;

/**
 * Plans collapsing `paths`, nodes of one network, into a new subnet in their place
 * (ADR 0014), as commands for one transaction:
 * 1. disconnect every wire touching the selection;
 * 2. create the subnet, auto-named (`subnet1`), with `inputs = max(4, distinct outer
 *    sources)` and `outputs = max(1, distinct outputs of the selection read outside)`;
 * 3. reparent the nodes into it, keeping their names;
 * 4. create one `subnet_input` per outer source (one source feeding several inputs gets
 *    one) and one `subnet_output` per output, numbered in `compareSources` order;
 * 5. wire outer sources into the subnet's inputs, inner producers into the
 *    `subnet_output`s, and put every disconnected wire back through them. Inputs keep
 *    their index, a multi-input its order.
 *
 * Display: when a selected node held display, the subnet takes it outside and that node
 * keeps it inside. Otherwise the outside is untouched, and inside display goes to the
 * node feeding output 1, else to the first selected node by path.
 *
 * Refused (as a result) for an empty selection, a missing path, nodes of different
 * networks, a `subnet_input` / `subnet_output`, a selection holding a block `begin` or
 * `meta` without its `end` or the end without them (`splits-block`, ADR 0029), and a
 * selection a node left outside both reads from and feeds (the subnet would feed itself).
 */
export function collapseIntoSubnetCommands(
  graph: Graph,
  types: NodeTypeRegistry,
  paths: readonly Path[],
  options: CollapseOptions = {},
): CollapseResult {
  const selection = [...new Set(paths)].sort();
  const firstSelected = selection[0];
  if (firstSelected === undefined) return planFailed({ type: "empty-selection" });
  for (const path of selection) {
    const node = graph.nodes[path];
    if (node === undefined) return planFailed({ type: "path-not-found", path });
    if (isSubnetBoundary(node)) return planFailed({ type: "boundary-node-selected", path });
  }
  const network = parentOf(firstSelected);
  if (selection.some((path) => parentOf(path) !== network)) {
    return planFailed({ type: "different-networks", paths: selection });
  }
  const selected = new Set<Path>(selection);
  const split = blockSplitBy(graph, types, network, selected);
  if (split !== undefined) return planFailed({ type: "splits-block", ...split });

  const incoming: Wire[] = [];
  const internal: Wire[] = [];
  const outgoing: Wire[] = [];
  for (const wire of graph.wires) {
    const fromInside = selected.has(wire.from.node);
    const toInside = selected.has(wire.to.node);
    if (fromInside && toInside) internal.push(wire);
    else if (toInside) incoming.push(wire);
    else if (fromInside) outgoing.push(wire);
  }
  const loopNode = nodeClosingLoop(graph.wires, selected, outgoing, incoming);
  if (loopNode !== undefined) return planFailed({ type: "collapse-would-loop", path: loopNode });

  const compare = options.compareSources ?? compareOutputRefs;
  const sources = distinctOutputs(incoming.map((wire) => wire.from)).sort(compare);
  const outward = distinctOutputs(outgoing.map((wire) => wire.from)).sort(compare);

  const siblingNames = new Set(nodesIn(graph, network).map(nameOf));
  const subnet = childPath(network, freeName(baseNameOfType(SUBNET_TYPE), siblingNames, true));
  const inside = (path: Path): Path => childPath(subnet, nameOf(path));
  const insideRef = (ref: OutputRef): OutputRef => ({ node: inside(ref.node), output: ref.output });

  const innerNames = new Set(selection.map(nameOf));
  const inputNodes = new Map<string, Path>();
  const outputNodes: Path[] = [];
  const commands: Command[] = [...disconnectCommands([...incoming, ...internal, ...outgoing])];

  const holder = displayHolder(graph, network);
  const holderSelected = holder !== undefined && selected.has(holder);
  commands.push({
    type: "node/create",
    nodeType: SUBNET_TYPE,
    parent: network,
    name: nameOf(subnet),
    parms: {
      inputs: Math.max(MIN_SUBNET_INPUTS, sources.length),
      outputs: Math.max(MIN_SUBNET_OUTPUTS, outward.length),
    },
    ...(holderSelected ? { flags: { display: true } } : {}),
  });

  // The first node into the empty subnet gets its display flag.
  for (const path of selection) commands.push({ type: "node/reparent", path, parent: subnet });

  sources.forEach((source, index) => {
    const name = freeName(baseNameOfType(SUBNET_INPUT_TYPE), innerNames, true);
    innerNames.add(name);
    inputNodes.set(outputKey(source), childPath(subnet, name));
    commands.push({ type: "node/create", nodeType: SUBNET_INPUT_TYPE, parent: subnet, name, parms: { input: index + 1 } });
  });
  outward.forEach((_, index) => {
    const name = freeName(baseNameOfType(SUBNET_OUTPUT_TYPE), innerNames, true);
    innerNames.add(name);
    outputNodes.push(childPath(subnet, name));
    commands.push({ type: "node/create", nodeType: SUBNET_OUTPUT_TYPE, parent: subnet, name, parms: { output: index + 1 } });
  });

  const innerDisplay = holderSelected ? holder : outward[0]?.node;
  if (innerDisplay !== undefined && innerDisplay !== firstSelected) {
    commands.push({ type: "flag/set", path: inside(innerDisplay), flag: "display", value: true });
  }

  sources.forEach((source, index) => {
    commands.push({ type: "wire/connect", from: source, to: { node: subnet, input: index } });
  });
  outward.forEach((ref, index) => {
    commands.push({ type: "wire/connect", from: insideRef(ref), to: { node: outputNodes[index] ?? subnet, input: 0 } });
  });

  const rewires: Rewire[] = [];
  for (const wire of internal) {
    rewires.push({ original: wire, replacement: { from: insideRef(wire.from), to: { node: inside(wire.to.node), input: wire.to.input } } });
  }
  for (const wire of incoming) {
    const inputNode = inputNodes.get(outputKey(wire.from)) ?? subnet;
    rewires.push({
      original: wire,
      replacement: { from: { node: inputNode, output: 0 }, to: { node: inside(wire.to.node), input: wire.to.input } },
    });
  }
  const outputIndex = new Map<string, number>();
  outward.forEach((ref, index) => outputIndex.set(outputKey(ref), index));
  for (const wire of outgoing) {
    const output = outputIndex.get(outputKey(wire.from)) ?? 0;
    rewires.push({ original: wire, replacement: { from: { node: subnet, output }, to: wire.to } });
  }
  commands.push(...reconnectCommands(graph, types, rewires));

  return { ok: true, commands, subnet };
}

/** By path, then output index. */
export function compareOutputRefs(a: OutputRef, b: OutputRef): number {
  if (a.node !== b.node) return a.node < b.node ? -1 : 1;
  return a.output - b.output;
}

function outputKey(ref: OutputRef): string {
  return `${String(ref.output)}:${ref.node}`;
}

function distinctOutputs(refs: readonly OutputRef[]): OutputRef[] {
  const seen = new Set<string>();
  const distinct: OutputRef[] = [];
  for (const ref of refs) {
    const key = outputKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    distinct.push({ node: ref.node, output: ref.output });
  }
  return distinct;
}

/**
 * A node outside the selection that is downstream of it and feeds it, so the subnet
 * would sit on a loop; undefined when there is none.
 */
function nodeClosingLoop(
  wires: readonly Wire[],
  selected: ReadonlySet<Path>,
  outgoing: readonly Wire[],
  incoming: readonly Wire[],
): Path | undefined {
  const downstream = new Set<Path>();
  const pending: Path[] = [];
  for (const wire of outgoing) {
    if (!downstream.has(wire.to.node)) {
      downstream.add(wire.to.node);
      pending.push(wire.to.node);
    }
  }
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) break;
    for (const wire of wiresFrom(wires, current)) {
      if (selected.has(wire.to.node) || downstream.has(wire.to.node)) continue;
      downstream.add(wire.to.node);
      pending.push(wire.to.node);
    }
  }
  for (const wire of incoming) {
    if (downstream.has(wire.from.node)) return wire.from.node;
  }
  return undefined;
}
