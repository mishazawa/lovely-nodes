// The For-Each loops the Tab menu offers ready-made (ADR 0021; lovely-nodes node tools,
// its ADR 0030), as Houdini's tools are: a Block Begin wired to a Block End, a Block
// Metadata beside them (unwired: the body reads it by path with `detail()`, or wires it
// into a wrangle), linked and set for the kind of loop. A pick pastes them where the
// menu opened; the body goes between begin and end.
import type { Graph, GraphNode, ParmValue } from "@lovely-nodes/core";
import type { NodeTool } from "@lovely-nodes/editor";
import { nodeTypeRefOf } from "../adapter/index.js";
import { blockBeginDeclaration, blockEndDeclaration, blockMetaDeclaration, type OperationDeclaration } from "../operations/index.js";

type ParmOverrides = Readonly<Record<string, ParmValue>>;

/** A node of the type with every parm at its default, then the overrides. */
function nodeOf(declaration: OperationDeclaration, overrides: ParmOverrides): GraphNode {
  const parms: Record<string, ParmValue> = {};
  for (const parm of declaration.parms) parms[parm.name] = parm.default;
  return { type: nodeTypeRefOf(declaration.name), parms: { ...parms, ...overrides }, flags: {} };
}

function loopTool(name: string, label: string, description: string, begin: ParmOverrides, end: ParmOverrides): NodeTool {
  const graph: Graph = {
    nodes: {
      "/foreach_begin1": nodeOf(blockBeginDeclaration, { blockpath: "../foreach_end1", ...begin }),
      "/foreach_count1": nodeOf(blockMetaDeclaration, { blockpath: "../foreach_end1" }),
      "/foreach_end1": nodeOf(blockEndDeclaration, end),
    },
    wires: [{ from: { node: "/foreach_begin1", output: 0 }, to: { node: "/foreach_end1", input: 0 } }],
  };
  const positions = { "/foreach_begin1": { x: 0, y: 0 }, "/foreach_count1": { x: 180, y: 0 }, "/foreach_end1": { x: 0, y: 200 } };
  return { name, label, description, aliases: ["foreach", "for each", "loop", "block"], fragment: { graph, positions } };
}

export const LOOP_TOOLS: readonly NodeTool[] = [
  loopTool(
    "foreachnamed",
    "For-Each Named Primitive",
    "Runs the body once per value of the primitive attribute name, on the primitives that have it; the results merged.",
    { method: "piece" },
    { itermethod: "pieces", method: "merge", class: "primitive", useattrib: true, attrib: "name" },
  ),
  loopTool("foreachprim", "For-Each Primitive", "Runs the body once per primitive; the results merged.", { method: "piece" }, { itermethod: "pieces", method: "merge", class: "primitive" }),
  loopTool("foreachpoint", "For-Each Point", "Runs the body once per point; the results merged.", { method: "piece" }, { itermethod: "pieces", method: "merge", class: "point" }),
  loopTool("forloop", "For Loop", "Runs the body Iterations times on the input; the results merged.", { method: "input" }, { itermethod: "count", method: "merge" }),
  loopTool(
    "forloopfeedback",
    "For Loop with Feedback",
    "Runs the body Iterations times, each time on the last result.",
    { method: "feedback" },
    { itermethod: "count", method: "feedback" },
  ),
];
