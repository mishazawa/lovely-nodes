import {
  DOT_TYPE,
  MIN_SUBNET_INPUTS,
  SUBNET_INPUT_TYPE,
  SUBNET_OUTPUT_TYPE,
  SUBNET_TYPE,
  baseNameOfType,
  childPath,
  freeName,
  nameOf,
  parentOf,
  portsOf,
  type Command,
  type Graph,
  type InputRef,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
} from "@lovely-nodes/core";
import { LAYOUT_LAYER_HEIGHT, nodesIn } from "./auto-layout.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import { insertIntoWire } from "./insert-into-wire.js";
import { nodeRow, setPosition, type Layout } from "./layout.js";
import { chooseInput } from "./port-choice.js";
import type { Selection } from "./scene.js";
import { selectNode } from "./selection.js";

export type TabCreateInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  readonly nodeType: NodeTypeRef;
  /** The network the view shows; the node is created in it. */
  readonly network: Path;
  /** The cursor in network units; the new node is centred on it. */
  readonly at: Point;
  readonly selection: Selection;
  readonly layout: Layout;
  /**
   * The output a dragged wire left from, when the menu was opened from one:
   * the new node is wired from it instead of from the selection. Absent or null otherwise.
   */
  readonly from?: OutputRef | null;
};

export type TabCreateResult = {
  /** The path the new node gets. */
  readonly path: Path;
  /** Every node the transaction creates: `path`, then a new subnet's boundary nodes. */
  readonly created: readonly Path[];
  /** One transaction: the create, and the wire from the current node (or the insert into the selected wire) when there is one. */
  readonly transaction: readonly Command[];
  /** The layout with the new node placed under the cursor (and a new subnet's children inside it). */
  readonly layout: Layout;
  /** The new node, selected. */
  readonly selection: Selection;
};

/**
 * What picking a node type in the Tab menu does: create the node under the
 * cursor and, as in Houdini, wire the current node's output 0 into it, all as
 * one transaction (one undo entry). The new node is named up front (the same
 * name core would give it) so the wire can refer to it. The wire goes into
 * the first fixed input that accepts the output's port type, else onto the
 * multi-input (appended, as its first wire) when that accepts it, else input 0
 * (`chooseInput`); there is none when the current node has no output, the new
 * type has no input, or the current node is in another network.
 *
 * When the node it is wired from holds the display flag, the new node takes
 * it (`flags.display` on its create), as in Houdini: adding at the end of the
 * displayed chain keeps showing its end. Only with a wire made; a dot never
 * takes it.
 *
 * With a wire selected instead, the new node is inserted into it as a dropped
 * node is (`insertIntoWire`): the create, then the two connects.
 *
 * With `from` (the menu opened from a dragged wire), the new node is wired
 * from that output by the same input rule (display likewise), and the
 * selection is not used.
 *
 * A new subnet comes with its boundary nodes in the same transaction: 4
 * `subnet_input`s (1–4) in a row at the top and one `subnet_output` at the
 * bottom. The `subnet_output` is created first, so it holds the inner display flag.
 */
export function tabCreate(input: TabCreateInput): TabCreateResult {
  const { graph, types, nodeType, network } = input;
  const taken = new Set(nodesIn(graph, network).map(nameOf));
  const path = childPath(network, freeName(baseNameOfType(nodeType), taken, true));

  const create: Command = { type: "node/create", nodeType, parent: network, name: nameOf(path) };
  const transaction: Command[] = [create];
  const dragged = input.from ?? null;
  const current = input.selection.current;
  // A dragged wire's output, else the current node's output 0.
  const source: OutputRef | null = dragged ?? (current === null ? null : { node: current, output: 0 });
  const to = source === null ? null : wireTargetFrom(input, source, path);
  if (source !== null && to !== null) {
    transaction.push({ type: "wire/connect", from: source, to });
    if (takesDisplayFrom(graph, source.node, nodeType)) transaction[0] = { ...create, flags: { display: true } };
  }
  if (dragged === null) transaction.push(...wireInsert(input, path));

  const position = { x: input.at.x - NODE_WIDTH / 2, y: input.at.y - NODE_HEIGHT / 2 };
  let layout = setPosition(input.layout, path, position);
  const created: Path[] = [path];
  if (nodeType === SUBNET_TYPE) {
    const children = subnetChildren(path);
    transaction.push(...children.commands);
    created.push(...children.paths);
    children.paths.forEach((child, index) => {
      const point = children.positions[index];
      if (point !== undefined) layout = setPosition(layout, child, point);
    });
  }
  return { path, created, transaction, layout, selection: selectNode(path) };
}

/**
 * The boundary nodes of a new, empty subnet at `subnet`: one `subnet_output` (created
 * first) and `subnet_input` 1–4, with their positions inside: the inputs in a row at the
 * top, the output centred below them.
 */
function subnetChildren(subnet: Path): { commands: Command[]; paths: Path[]; positions: Point[] } {
  const output = childPath(subnet, `${baseNameOfType(SUBNET_OUTPUT_TYPE)}1`);
  const commands: Command[] = [
    { type: "node/create", nodeType: SUBNET_OUTPUT_TYPE, parent: subnet, name: nameOf(output), parms: { output: 1 } },
  ];
  const paths: Path[] = [output];
  for (let input = 1; input <= MIN_SUBNET_INPUTS; input++) {
    const name = `${baseNameOfType(SUBNET_INPUT_TYPE)}${input}`;
    commands.push({ type: "node/create", nodeType: SUBNET_INPUT_TYPE, parent: subnet, name, parms: { input } });
    paths.push(childPath(subnet, name));
  }
  const inputRow = nodeRow(MIN_SUBNET_INPUTS, 0, 0);
  const outputAt = nodeRow(1, 0, 3 * LAYOUT_LAYER_HEIGHT);
  return { commands, paths, positions: [...outputAt, ...inputRow] };
}

/** True when a node of `nodeType` wired from `from` takes the display flag: `from` holds it and the new node is not a dot. */
function takesDisplayFrom(graph: Graph, from: Path, nodeType: NodeTypeRef): boolean {
  return graph.nodes[from]?.flags.display === true && nodeType !== DOT_TYPE;
}

/** The input of the new node at `path` that `from` is wired into, or null when it is in another network, has no such output, or nothing fits. */
function wireTargetFrom(input: TabCreateInput, from: OutputRef, path: Path): InputRef | null {
  if (parentOf(from.node) !== input.network) return null;
  const node = input.graph.nodes[from.node];
  if (node === undefined) return null;
  const output = portsOf(node, input.types)?.outputs[from.output];
  // The node does not exist yet: it gets the ports of a fresh node of its type.
  const created = portsOf({ type: input.nodeType, parms: {} }, input.types);
  if (output === undefined || created === undefined) return null;
  const choice = chooseInput(created, output.type);
  return choice === null ? null : { node: path, input: choice.input };
}

/** The two connects inserting the new node into the selected wire, or none when no wire of the network is selected. */
function wireInsert(input: TabCreateInput, path: Path): readonly Command[] {
  const wire = input.selection.wire;
  if (wire === null || parentOf(wire.node) !== input.network) return [];
  const ports = portsOf({ type: input.nodeType, parms: {} }, input.types);
  if (ports === undefined) return [];
  return insertIntoWire({ graph: input.graph, types: input.types, wire, path, ports })?.commands ?? [];
}
