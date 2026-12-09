// The graph the app opens with: a Test Geometry wired into an Attribute Wrangle,
// the display flag on the wrangle. Built with core's commands, so every parm is
// filled from its type's defaults exactly as the editor would.
import { applyTransaction, emptyGraph, type Graph, type NodeTypeRegistry } from "@lovely-nodes/core";
import { nodeTypeRefOf } from "../adapter/index.js";

export const INITIAL_SOURCE = "/testgeometry1";
export const INITIAL_WRANGLE = "/attribwrangle1";

export function initialGraph(types: NodeTypeRegistry): Graph {
  const result = applyTransaction(
    emptyGraph(),
    [
      { type: "node/create", nodeType: nodeTypeRefOf("testgeometry"), parent: "/", name: "testgeometry1" },
      { type: "node/create", nodeType: nodeTypeRefOf("attribwrangle"), parent: "/", name: "attribwrangle1", flags: { display: true } },
      { type: "wire/connect", from: { node: INITIAL_SOURCE, output: 0 }, to: { node: INITIAL_WRANGLE, input: 0 } },
    ],
    types,
  );
  // The commands are fixed and the types are ours: a refusal is a programming error.
  if (!result.ok) throw new Error(`initialGraph: ${JSON.stringify(result.error)}`);
  return result.graph;
}
