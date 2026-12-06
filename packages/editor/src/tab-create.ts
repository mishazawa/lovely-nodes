import {
  acceptsPortType,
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
  type Path,
} from "@lovely-nodes/core";
import { nodesIn } from "./auto-layout.js";
import { NODE_HEIGHT, NODE_WIDTH, type Point } from "./geometry.js";
import { setPosition, type Layout } from "./layout.js";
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
};

export type TabCreateResult = {
  /** The path the new node gets. */
  readonly path: Path;
  /** One transaction: the create, and the wire from the current node when there is one. */
  readonly transaction: readonly Command[];
  /** The layout with the new node placed under the cursor. */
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
 * multi-input (appended, as its first wire) when that accepts it, else input 0;
 * there is none when the current node has no output, the new type has no
 * input, or the current node is in another network.
 */
export function tabCreate(input: TabCreateInput): TabCreateResult {
  const { graph, types, nodeType, network } = input;
  const taken = new Set(nodesIn(graph, network).map(nameOf));
  const path = childPath(network, freeName(baseNameOfType(nodeType), taken, true));

  const transaction: Command[] = [{ type: "node/create", nodeType, parent: network, name: nameOf(path) }];
  const to = wireTarget(input, path);
  const from = input.selection.current;
  if (from !== null && to !== null) transaction.push({ type: "wire/connect", from: { node: from, output: 0 }, to });

  const position = { x: input.at.x - NODE_WIDTH / 2, y: input.at.y - NODE_HEIGHT / 2 };
  return { path, transaction, layout: setPosition(input.layout, path, position), selection: selectNode(path) };
}

function wireTarget(input: TabCreateInput, path: Path): InputRef | null {
  const selected = input.selection.current;
  if (selected === null || parentOf(selected) !== input.network) return null;
  const node = input.graph.nodes[selected];
  if (node === undefined) return null;
  const output = portsOf(node, input.types)?.outputs[0];
  // The node does not exist yet: it gets the ports of a fresh node of its type.
  const created = portsOf({ type: input.nodeType, parms: {} }, input.types);
  if (output === undefined || created === undefined) return null;
  const { inputs, multiInput } = created;
  if (inputs.length === 0 && multiInput === undefined) return null;
  const accepting = inputs.findIndex((port) => acceptsPortType(port, output.type));
  if (accepting !== -1) return { node: path, input: accepting };
  // The new node's multi-input is empty, so its first wire is input `inputs.length`.
  if (multiInput !== undefined && acceptsPortType(multiInput, output.type)) return { node: path, input: inputs.length };
  return { node: path, input: 0 };
}
