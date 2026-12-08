import { blockSplitBy } from "./blocks.js";
import type { Command } from "./command.js";
import { displayHolder } from "./display.js";
import type { Graph, OutputRef, Wire } from "./graph.js";
import { freeName } from "./naming.js";
import { nodesIn } from "./network.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { childPath, nameOf, parentOf, type Path } from "./path.js";
import { planFailed, type PlanResult } from "./plan-result.js";
import { disconnectCommands, reconnectCommands, type Rewire } from "./rewire.js";
import { SUBNET_INPUT_TYPE, isSubnet, isSubnetBoundary, subnetOutputNode } from "./subnet.js";
import { wireInto } from "./wires.js";

/** `extracted`: the paths the subnet's children (all but its boundary nodes) will have. */
export type ExtractResult = PlanResult<{ readonly extracted: readonly Path[] }>;

/**
 * Plans replacing the subnet at `path` with its contents, one level (ADR 0014), as
 * commands for one transaction:
 * 1. disconnect every wire touching the subnet or its children;
 * 2. reparent the children, except `subnet_input` / `subnet_output`, into the subnet's
 *    network; a taken name gets the lowest free number (`hflip1` → `hflip2`), computed
 *    here so later commands name the right paths;
 * 3. wire what fed each subnet input straight into the nodes its `subnet_input`s fed,
 *    and what feeds each subnet output inside (its `subnet_output`, for output 1 else
 *    the inner display node) straight into the subnet's consumers. Inputs keep their
 *    index, a multi-input its order; a wire with nothing on the other side is dropped
 *    and the multi-input closes up;
 * 4. delete the subnet with its boundary nodes.
 *
 * Display: when the subnet held display, its inner display node keeps it outside; when
 * that is a boundary node (or there is none), what fed output 1 gets it; failing that,
 * deleting the subnet moves it as delete does. When the subnet did not hold display, the
 * moved nodes arrive without it. A bypass flag on the subnet is dropped with it.
 *
 * Refused for a missing path, a node that is not a subnet, and a plan that would leave a
 * block `begin` or `meta` and its `end` in different networks (`splits-block`, ADR
 * 0029); as every child but the boundary nodes moves out, that takes a block member that
 * is a boundary node, which core's types never are.
 */
export function extractSubnetCommands(graph: Graph, types: NodeTypeRegistry, path: Path): ExtractResult {
  const subnet = graph.nodes[path];
  if (subnet === undefined) return planFailed({ type: "path-not-found", path });
  if (!isSubnet(subnet)) return planFailed({ type: "not-a-subnet", path });

  const network = parentOf(path);
  const children = nodesIn(graph, path);
  const touched = new Set<Path>([path, ...children]);
  const moved = new Map<Path, Path>();
  const taken = new Set(nodesIn(graph, network).map(nameOf));
  for (const child of children) {
    const node = graph.nodes[child];
    if (node === undefined || isSubnetBoundary(node)) continue;
    const name = freeName(nameOf(child), taken, false);
    taken.add(name);
    moved.set(child, childPath(network, name));
  }
  // Every child but the boundary nodes moves out, so only a block holding one could split.
  const split = blockSplitBy(graph, types, path, new Set(moved.keys()));
  if (split !== undefined) return planFailed({ type: "splits-block", ...split });

  /** What `ref`, an output inside the subnet, is once the subnet is gone. */
  const resolve = (ref: OutputRef): OutputRef | undefined => {
    const node = graph.nodes[ref.node];
    if (node?.type === SUBNET_INPUT_TYPE) {
      const input = node.parms["input"];
      if (typeof input !== "number" || !Number.isInteger(input) || input < 1) return undefined;
      return wireInto(graph.wires, { node: path, input: input - 1 })?.from;
    }
    const target = moved.get(ref.node);
    return target === undefined ? undefined : { node: target, output: ref.output };
  };
  /** What the subnet's output `output` (0-based) stands for once the subnet is gone. */
  const producer = (output: number): OutputRef | undefined => {
    const outputNode = subnetOutputNode(graph, path, output);
    if (outputNode !== undefined) {
      const feed = wireInto(graph.wires, { node: outputNode, input: 0 });
      return feed === undefined ? undefined : resolve(feed.from);
    }
    if (output !== 0) return undefined;
    const display = displayHolder(graph, path);
    return display === undefined ? undefined : resolve({ node: display, output: 0 });
  };

  const disconnected: Wire[] = [];
  const rewires: Rewire[] = [];
  for (const wire of graph.wires) {
    if (!touched.has(wire.from.node) && !touched.has(wire.to.node)) continue;
    disconnected.push(wire);
    const target = moved.get(wire.to.node);
    let from: OutputRef | undefined;
    let to: Path | undefined;
    if (target !== undefined) {
      // Into a child that moves out: from another child or a `subnet_input`.
      from = resolve(wire.from);
      to = target;
    } else if (wire.from.node === path) {
      // From the subnet into a consumer outside.
      from = producer(wire.from.output);
      to = wire.to.node;
    }
    // Into the subnet or into a boundary node: gone with them.
    const replacement = from === undefined || to === undefined ? undefined : { from, to: { node: to, input: wire.to.input } };
    rewires.push({ original: wire, replacement });
  }

  const commands: Command[] = [...disconnectCommands(disconnected)];
  for (const [child, target] of moved) {
    commands.push({ type: "node/reparent", path: child, parent: network, name: nameOf(target) });
  }
  if (displayHolder(graph, network) === path) {
    const innerDisplay = displayHolder(graph, path);
    const heir = (innerDisplay === undefined ? undefined : moved.get(innerDisplay)) ?? producer(0)?.node;
    if (heir !== undefined) commands.push({ type: "flag/set", path: heir, flag: "display", value: true });
  }
  commands.push(...reconnectCommands(graph, types, rewires));
  commands.push({ type: "node/delete", path });

  return { ok: true, commands, extracted: [...moved.values()] };
}
