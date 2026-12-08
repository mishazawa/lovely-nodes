import {
  acceptsPortType,
  portsOf,
  forwardedSource,
  type Graph,
  type InputPort,
  type NodePorts,
  type NodeTypeRegistry,
  type OutputRef,
  type PortType,
} from "@lovely-nodes/core";

/** The input a new wire goes into, and whether that input accepts the wire's type. */
export type InputChoice = {
  readonly input: number;
  readonly accepted: boolean;
};

/**
 * Which input of a node with `ports` and no wires yet a wire carrying
 * `portType` goes into (the Tab-menu rule, shared by drop-onto-wire): the
 * first fixed input that accepts the type, else the multi-input when it
 * accepts it (its first wire is input `inputs.length`), else input 0, not
 * accepted, so `validate` reports the mismatch (ADR 0004). A null `portType`
 * (unknown) is taken by the first input there is, as accepted. Null when the
 * node has no input at all.
 */
export function chooseInput(ports: NodePorts, portType: PortType | null): InputChoice | null {
  const { inputs, multiInput } = ports;
  if (inputs.length === 0 && multiInput === undefined) return null;
  if (portType === null) return { input: 0, accepted: true };
  for (let index = 0; index < inputs.length; index++) {
    const port = inputs[index];
    if (port !== undefined && acceptsPortType(port, portType)) return { input: index, accepted: true };
  }
  if (multiInput !== undefined && acceptsPortType(multiInput, portType)) return { input: inputs.length, accepted: true };
  return { input: 0, accepted: false };
}

/** Which inputs of a node are taken, for `chooseFreeInput`. */
export type InputOccupancy = {
  /** Fixed inputs that have a wire. */
  readonly occupied: ReadonlySet<number>;
  /** Fixed inputs whose wire may not be replaced (e.g. made earlier in the same gesture). */
  readonly kept: ReadonlySet<number>;
  /** How many wires the multi-input holds now. */
  readonly multiWires: number;
};

/**
 * Which input of a node that may already have wires a new wire carrying
 * `portType` goes into (the wire stroke's rule, docs/editor/gestures.md "Wire many nodes
 * in one stroke"): the first free fixed input that accepts the type, else the
 * multi-input when it accepts it (appended after its `multiWires` wires),
 * else the first occupied fixed input that accepts it, replacing its wire (the
 * Tab-menu rule); an input in `kept` is never replaced. When no input accepts
 * the type at all: input 0, not accepted (ADR 0004), or for a node with only a
 * multi-input, appended there. A null `portType` (unknown) is accepted by
 * every input. Null when the node has no input, or every candidate is kept.
 */
export function chooseFreeInput(ports: NodePorts, portType: PortType | null, occupancy: InputOccupancy): InputChoice | null {
  const { inputs, multiInput } = ports;
  if (inputs.length === 0 && multiInput === undefined) return null;
  const accepts = (port: InputPort | undefined): boolean =>
    port !== undefined && (portType === null || acceptsPortType(port, portType));
  const append = inputs.length + occupancy.multiWires;
  for (let index = 0; index < inputs.length; index++) {
    if (!occupancy.occupied.has(index) && accepts(inputs[index])) return { input: index, accepted: true };
  }
  if (accepts(multiInput)) return { input: append, accepted: true };
  let anyAccepts = false;
  for (let index = 0; index < inputs.length; index++) {
    if (!accepts(inputs[index])) continue;
    anyAccepts = true;
    if (!occupancy.kept.has(index)) return { input: index, accepted: true };
  }
  if (anyAccepts) return null;
  if (inputs.length === 0) return { input: append, accepted: false };
  return occupancy.kept.has(0) ? null : { input: 0, accepted: false };
}

/**
 * Which output of a node with `ports` feeds an input `consumer`: the first
 * output whose type it accepts, else output 0. An unknown consumer input
 * takes output 0. Null when the node has no output.
 */
export function chooseOutput(ports: NodePorts, consumer: InputPort | undefined): number | null {
  if (ports.outputs.length === 0) return null;
  if (consumer === undefined) return 0;
  for (let index = 0; index < ports.outputs.length; index++) {
    const port = ports.outputs[index];
    if (port !== undefined && acceptsPortType(consumer, port.type)) return index;
  }
  return 0;
}

/**
 * The type a wire leaving `from` carries, as `validate` sees it: looked up
 * through dots, subnet boundaries, bypassed nodes (ADR 0016) and a block's
 * begin and end (ADR 0030). Null when it
 * leads to nothing (an empty dot or bypass input) or to a node of an unknown type.
 */
export function wireSourceType(graph: Graph, types: NodeTypeRegistry, from: OutputRef): PortType | null {
  // With the types, a block begin's or end's `*` output is followed to what reaches it (ADR 0030).
  const ref = forwardedSource(graph, from, types);
  if (ref === undefined) return null;
  const node = graph.nodes[ref.node];
  if (node === undefined) return null;
  return portsOf(node, types)?.outputs[ref.output]?.type ?? null;
}
