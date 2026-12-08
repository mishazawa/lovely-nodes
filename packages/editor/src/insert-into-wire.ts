import { inputPortAt, portsOf, type Command, type Graph, type InputRef, type NodePorts, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import { chooseInput, chooseOutput, wireSourceType } from "./port-choice.js";

export type InsertIntoWireInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  /** The wire to insert into, identified by its input end. */
  readonly wire: InputRef;
  /** The node to insert: a node with no wire out (its inputs may be wired; the insert replaces the one it goes into), or one the same transaction creates first. */
  readonly path: Path;
  /** Its ports (a node not created yet has those of a fresh node of its type). */
  readonly ports: NodePorts;
};

export type InsertIntoWirePlan = {
  /** `wire/connect` source → node, then `wire/connect` node → consumer, which replaces the old wire. */
  readonly commands: readonly Command[];
  /** False when no input of the node accepts the wire's type: it still goes into input 0. */
  readonly accepted: boolean;
};

/**
 * Plans inserting the node at `path` into a wire (docs/editor/gestures.md "Drop a node
 * onto a wire"): the wire's upper part goes into the input `chooseInput`
 * picks for its source type, the lower part leaves from the output
 * `chooseOutput` picks for the consumer's input. The second connect replaces
 * the old wire at the same input, so a multi-input keeps its order. Pure; null
 * when there is no wire into `wire`, or the node lacks an input or an output.
 */
export function insertIntoWire(input: InsertIntoWireInput): InsertIntoWirePlan | null {
  const { graph, types, path, ports } = input;
  const existing = graph.wires.find((candidate) => candidate.to.node === input.wire.node && candidate.to.input === input.wire.input);
  if (existing === undefined) return null;
  const into = chooseInput(ports, wireSourceType(graph, types, existing.from));
  const consumer = graph.nodes[existing.to.node];
  const consumerPorts = consumer === undefined ? undefined : portsOf(consumer, types);
  const output = chooseOutput(ports, consumerPorts === undefined ? undefined : inputPortAt(consumerPorts, existing.to.input));
  if (into === null || output === null) return null;
  return {
    commands: [
      { type: "wire/connect", from: existing.from, to: { node: path, input: into.input } },
      { type: "wire/connect", from: { node: path, output }, to: existing.to },
    ],
    accepted: into.accepted,
  };
}
