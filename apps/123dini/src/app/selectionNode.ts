// What Delete and G over a viewport selection make (ADR 0013): a Blast or a Group node
// after the display node, wired from it, holding the picked numbers as its Group
// pattern, with the display flag. As in Houdini, the selection itself is not part of
// the graph; only the node it makes is. Pure: core commands out, run by main.ts.
import { childPath, type Command, type Graph, type Path } from "@lovely-nodes/core";
import { nodeTypeRefOf } from "../adapter/index.js";
import { numbersPattern } from "../geometry/index.js";
import type { ComponentSelection, SelectionCommand } from "../viewport/index.js";

export type SelectionNode = {
  /** One transaction: create the node, wire it under the display node. */
  readonly commands: readonly Command[];
  /** The path the new node gets. */
  readonly path: Path;
};

/** `<base>1`, `<base>2`, … : the first name no node of `network` has. */
export function freeName(graph: Graph, network: Path, base: string): string {
  for (let n = 1; ; n++) {
    const name = `${base}${n}`;
    if (graph.nodes[childPath(network, name)] === undefined) return name;
  }
}

export function selectionNode(graph: Graph, network: Path, display: Path, command: SelectionCommand, selection: ComponentSelection): SelectionNode {
  const pattern = numbersPattern(selection.elements);
  const isPoints = selection.type === "point";
  const base = command === "delete" ? "blast" : "group";
  const name = freeName(graph, network, base);
  const path = childPath(network, name);
  const parms: Readonly<Record<string, string>> =
    command === "delete"
      ? { group: pattern, grouptype: isPoints ? "points" : "prims" }
      : { basegroup: pattern, grouptype: isPoints ? "points" : "prims", groupname: name };
  return {
    path,
    commands: [
      { type: "node/create", nodeType: nodeTypeRefOf(command === "delete" ? "blast" : "groupcreate"), parent: network, name, parms, flags: { display: true } },
      { type: "wire/connect", from: { node: display, output: 0 }, to: { node: path, input: 0 } },
    ],
  };
}
