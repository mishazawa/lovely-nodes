import { displayHolder } from "./display.js";
import { isDot } from "./dot.js";
import type { Graph, InputRef, OutputRef } from "./graph.js";
import { getNodeType, type NodeTypeRegistry } from "./node-type.js";
import { parentOf, type Path } from "./path.js";
import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, isSubnet, subnetOutputNode } from "./subnet.js";
import { wireInto } from "./wires.js";

/**
 * The output that really feeds `to` once bypassed nodes, dots and subnet boundaries are
 * followed: a bypassed node forwards whatever reaches its input 0, whichever of its
 * outputs is read; a dot forwards what reaches its input; a `subnet_input` stands for what feeds that input of its subnet
 * outside; a subnet output is what feeds its `subnet_output` inside (output 0 falls back
 * to the inner display node). Undefined when the input is unwired, something on the way
 * leads to nothing (an empty input 0 or dot input, an unwired subnet input, no `subnet_output`), or
 * the way loops.
 */
export function effectiveSource(graph: Graph, to: InputRef): OutputRef | undefined {
  const wire = wireInto(graph.wires, to);
  return wire === undefined ? undefined : resolveOutput(graph, wire.from, true);
}

/**
 * The output `ref` stands for once subnet boundaries and dots are crossed, following
 * bypass only on subnets (neither a subnet nor a dot has an output type of its own); a
 * bypassed ordinary node is returned as it is. This is the output whose type a consumer
 * of `ref` sees.
 */
export function sourceThroughSubnets(graph: Graph, ref: OutputRef): OutputRef | undefined {
  return resolveOutput(graph, ref, false);
}

/**
 * The output whose type a consumer of `ref` really receives: like `sourceThroughSubnets`,
 * but a bypassed node of any kind is passed through to what reaches its input 0 (ADR
 * 0016). With `types`, so is an output typed `*` of a block `begin` or `end` (ADR 0029),
 * so one begin and end pair serves every port type. Undefined when that leads to nothing.
 */
export function forwardedSource(graph: Graph, ref: OutputRef, types?: NodeTypeRegistry): OutputRef | undefined {
  return resolveOutput(graph, ref, true, types);
}

function resolveOutput(graph: Graph, start: OutputRef, followBypass: boolean, types?: NodeTypeRegistry): OutputRef | undefined {
  const visited = new Set<string>();
  let ref: OutputRef | undefined = start;
  while (ref !== undefined) {
    const key = `${ref.output}:${ref.node}`;
    if (visited.has(key)) return undefined;
    visited.add(key);

    const node = graph.nodes[ref.node];
    if (node === undefined) return ref;
    if (isDot(node)) {
      ref = sourceInto(graph, { node: ref.node, input: 0 });
    } else if (node.flags.bypass === true && (followBypass || isSubnet(node))) {
      ref = sourceInto(graph, { node: ref.node, input: 0 });
    } else if (isSubnet(node)) {
      ref = subnetOutputSource(graph, ref);
    } else if (node.type === SUBNET_INPUT_TYPE) {
      ref = subnetInputSource(graph, ref.node, node.parms["input"]);
    } else if (types !== undefined && forwardsStar(types, node.type, ref.output)) {
      ref = sourceInto(graph, { node: ref.node, input: 0 });
    } else if (node.type === SUBNET_OUTPUT_TYPE) {
      // It has no outputs: reached only as a display node standing for its subnet's output 0.
      return undefined;
    } else {
      return ref;
    }
  }
  return undefined;
}

/** Whether output `output` of a node of type `type` is a block begin's or end's `*` output. */
function forwardsStar(types: NodeTypeRegistry, type: string, output: number): boolean {
  const nodeType = getNodeType(types, type);
  const role = nodeType?.block?.role;
  if (role !== "begin" && role !== "end") return false;
  return nodeType?.outputs[output]?.type === "*";
}

function sourceInto(graph: Graph, to: InputRef): OutputRef | undefined {
  return wireInto(graph.wires, to)?.from;
}

/** What a subnet's output stands for inside: the source of its `subnet_output`, else for output 0 the display node. */
function subnetOutputSource(graph: Graph, ref: OutputRef): OutputRef | undefined {
  const outputNode = subnetOutputNode(graph, ref.node, ref.output);
  if (outputNode !== undefined) return sourceInto(graph, { node: outputNode, input: 0 });
  if (ref.output !== 0) return undefined;
  const display = displayHolder(graph, ref.node);
  return display === undefined ? undefined : { node: display, output: 0 };
}

/** What feeds the subnet input a `subnet_input` stands for; undefined outside a subnet or out of range. */
function subnetInputSource(graph: Graph, path: Path, input: unknown): OutputRef | undefined {
  const subnet = parentOf(path);
  if (!isSubnet(graph.nodes[subnet]) || typeof input !== "number" || !Number.isInteger(input) || input < 1) {
    return undefined;
  }
  return sourceInto(graph, { node: subnet, input: input - 1 });
}
