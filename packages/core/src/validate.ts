import { effectiveSource } from "./effective-source.js";
import type { Graph, GraphNode, OutputRef } from "./graph.js";
import { getNodeType, type InputPort, type NodeType, type NodeTypeRegistry, type PortType } from "./node-type.js";
import { inputPortAt, multiWireCount } from "./multi-input.js";
import type { Path } from "./path.js";
import type { Problem } from "./problem.js";

/** Whether an input takes an output of `portType`; `*` accepts anything. */
export function acceptsPortType(input: InputPort, portType: PortType): boolean {
  return input.accepts.includes("*") || input.accepts.includes(portType);
}

/**
 * Every problem in the graph, ordered by node path. Pure: types never block an
 * edit, so this is where mismatches and missing pieces are found (ADR 0004).
 */
export function validate(graph: Graph, types: NodeTypeRegistry): Problem[] {
  const problems: Problem[] = [];
  const paths = Object.keys(graph.nodes).sort();
  for (const path of paths) {
    const node = graph.nodes[path];
    if (node === undefined) continue;
    const nodeType = getNodeType(types, node.type);
    if (nodeType === undefined) {
      problems.push({ type: "unknown-node-type", path, nodeType: node.type });
      continue;
    }
    problems.push(...parmProblems(path, node, nodeType));
    problems.push(...portRangeProblems(graph, path, nodeType));
    problems.push(...portTypeProblems(graph, types, path, nodeType));
    if (node.flags.bypass === true) {
      problems.push(...bypassProblems(graph, types, path, nodeType));
    } else {
      problems.push(...emptyInputProblems(graph, path, nodeType));
    }
  }
  return problems;
}

function parmProblems(path: Path, node: GraphNode, nodeType: NodeType): Problem[] {
  const problems: Problem[] = [];
  for (const [parm, value] of Object.entries(node.parms)) {
    const template = nodeType.parms.find((candidate) => candidate.name === parm);
    if (template === undefined) {
      problems.push({ type: "undeclared-parm", path, parm });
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

/** Wires into or out of this node at a port index its type does not declare. */
function portRangeProblems(graph: Graph, path: Path, nodeType: NodeType): Problem[] {
  const problems: Problem[] = [];
  for (const wire of graph.wires) {
    if (wire.to.node === path && inputPortAt(nodeType, wire.to.input) === undefined) {
      problems.push({ type: "port-out-of-range", path, port: "input", index: wire.to.input });
    }
  }
  for (const wire of graph.wires) {
    if (wire.from.node === path && wire.from.output >= nodeType.outputs.length) {
      problems.push({ type: "port-out-of-range", path, port: "output", index: wire.from.output });
    }
  }
  return problems;
}

/** Wires into this node whose source's declared output type the input does not accept. */
function portTypeProblems(graph: Graph, types: NodeTypeRegistry, path: Path, nodeType: NodeType): Problem[] {
  const problems: Problem[] = [];
  for (const wire of graph.wires) {
    if (wire.to.node !== path) continue;
    const input = inputPortAt(nodeType, wire.to.input);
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
function emptyInputProblems(graph: Graph, path: Path, nodeType: NodeType): Problem[] {
  const problems: Problem[] = [];
  const required = Math.min(nodeType.minInputs ?? nodeType.inputs.length, nodeType.inputs.length);
  for (let input = 0; input < required; input++) {
    if (effectiveSource(graph, { node: path, input }) === undefined) {
      problems.push({ type: "empty-input", path, input });
    }
  }
  const min = nodeType.multiInput?.min ?? 0;
  if (min > 0) {
    const first = nodeType.inputs.length;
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
 * A bypassed node forwards what reaches its input 0 in place of its output 0; it is a
 * problem when that type differs from the output 0 type. A bypassed node's own empty
 * inputs are not its problem: the consumer that ends up with nothing reports it.
 */
function bypassProblems(graph: Graph, types: NodeTypeRegistry, path: Path, nodeType: NodeType): Problem[] {
  const output = nodeType.outputs[0];
  if (inputPortAt(nodeType, 0) === undefined || output === undefined) return [];
  const source = effectiveSource(graph, { node: path, input: 0 });
  if (source === undefined) return [];
  const inputType = outputTypeOf(graph, types, source);
  if (inputType === undefined || inputType === output.type) return [];
  return [{ type: "bypass-type-mismatch", path, inputType, outputType: output.type }];
}

/** The declared type of an output, or undefined when its node, type or port is unknown. */
function outputTypeOf(graph: Graph, types: NodeTypeRegistry, ref: OutputRef): PortType | undefined {
  const node = graph.nodes[ref.node];
  if (node === undefined) return undefined;
  return getNodeType(types, node.type)?.outputs[ref.output]?.type;
}
