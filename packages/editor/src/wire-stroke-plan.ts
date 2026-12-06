import {
  applyCommand,
  inputPortAt,
  portsOf,
  type Command,
  type Graph,
  type NodePorts,
  type NodeTypeRegistry,
  type Path,
  type Wire,
} from "@lovely-nodes/core";
import { chooseFreeInput, chooseOutput, wireSourceType, type InputOccupancy } from "./port-choice.js";

export type WireStrokePlanInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  /** The nodes the stroke visited, in visit order, each once. */
  readonly visited: readonly Path[];
};

/**
 * Plans the wires a wire stroke makes (docs/editor/gestures.md "Wire many nodes in one
 * stroke"), in the order they are made. Pure. A node listed twice counts at
 * its first visit only.
 * - A node with inputs receives the output of the node visited before it.
 * - Nodes without inputs accumulate; the next node with inputs takes all of
 *   them, in visit order, each into the input `chooseFreeInput` picks: free
 *   fixed inputs and the multi-input first. Only the first of them may replace
 *   a wire the node already has; a source with no input left stays unconnected.
 * - Each wire leaves from the output `chooseOutput` picks for its input.
 * A node with inputs that follows a node with inputs takes only that one, so
 * sources accumulated before a node with inputs are used up by it. Nodes of
 * unknown type are skipped, a source without outputs feeds nothing, and a wire
 * that would close a loop is left out. Each wire is planned on the graph with
 * the earlier ones made, so a dot wired earlier in the stroke passes its type on.
 */
export function planWireStroke(input: WireStrokePlanInput): Wire[] {
  const { types } = input;
  let graph = input.graph;
  const planned: Wire[] = [];
  let accumulated: Path[] = [];
  let previous: Path | null = null;
  const seen = new Set<Path>();
  for (const path of input.visited) {
    // A revisit is ignored, so the stroke never closes a loop through it.
    if (seen.has(path)) continue;
    seen.add(path);
    const node = graph.nodes[path];
    const ports = node === undefined ? undefined : portsOf(node, types);
    if (ports === undefined) continue;
    if (ports.inputs.length === 0 && ports.multiInput === undefined) {
      accumulated.push(path);
      continue;
    }
    const sources = accumulated.length > 0 ? accumulated : previous === null ? [] : [previous];
    const into = wiresInto(graph, types, path, ports, sources);
    graph = into.graph;
    planned.push(...into.wires);
    accumulated = [];
    previous = path;
  }
  return planned;
}

/** One `wire/connect` per planned wire, in order: the stroke's transaction. */
export function wireStrokeCommands(wires: readonly Wire[]): Command[] {
  return wires.map(connectCommand);
}

/**
 * The wires from `sources` into the node at `target`, one source after
 * another, each planned on the graph with the earlier ones made, and the graph
 * with all of them made. A wire that would close a loop is dropped here and
 * leaves its input free.
 */
function wiresInto(
  graph: Graph,
  types: NodeTypeRegistry,
  target: Path,
  ports: NodePorts,
  sources: readonly Path[],
): { graph: Graph; wires: Wire[] } {
  const wires: Wire[] = [];
  let working = graph;
  for (const source of sources) {
    const sourceNode = working.nodes[source];
    const sourcePorts = sourceNode === undefined ? undefined : portsOf(sourceNode, types);
    if (sourcePorts === undefined || sourcePorts.outputs.length === 0) continue;
    // Only the first wire into the node may replace one it already has.
    const occupancy = occupancyOf(working, target, ports, wires.length > 0);
    const choice = chooseFreeInput(ports, wireSourceType(working, types, { node: source, output: 0 }), occupancy);
    if (choice === null) continue;
    const output = chooseOutput(sourcePorts, inputPortAt(ports, choice.input));
    if (output === null) continue;
    const wire: Wire = { from: { node: source, output }, to: { node: target, input: choice.input } };
    const result = applyCommand(working, connectCommand(wire), types);
    if (!result.ok) continue;
    working = result.graph;
    wires.push(wire);
  }
  return { graph: working, wires };
}

/** Which inputs of `target` are taken in `graph`; with `keepAll`, none of them may be replaced. */
function occupancyOf(graph: Graph, target: Path, ports: NodePorts, keepAll: boolean): InputOccupancy {
  const occupied = new Set<number>();
  let multiWires = 0;
  for (const wire of graph.wires) {
    if (wire.to.node !== target) continue;
    if (wire.to.input < ports.inputs.length) occupied.add(wire.to.input);
    else multiWires++;
  }
  return { occupied, kept: keepAll ? occupied : new Set(), multiWires };
}

function connectCommand(wire: Wire): Command {
  return { type: "wire/connect", from: wire.from, to: wire.to };
}
