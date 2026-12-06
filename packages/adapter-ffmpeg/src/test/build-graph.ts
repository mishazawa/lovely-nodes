// Test-only: builds a graph through core commands so tests exercise real naming and flags.
import {
  applyTransaction,
  emptyGraph,
  type Command,
  type Graph,
  type NodeTypeRegistry,
  type ParmValue,
} from "@lovely-nodes/core";
import { ffmpegTypes } from "../node-types.js";

export function buildGraph(commands: readonly Command[], types: NodeTypeRegistry = ffmpegTypes): Graph {
  const result = applyTransaction(emptyGraph(), commands, types);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.graph;
}

/** `node/create` in the root network. */
export function create(nodeType: string, parms?: Readonly<Record<string, ParmValue>>): Command {
  return parms === undefined
    ? { type: "node/create", nodeType, parent: "/" }
    : { type: "node/create", nodeType, parent: "/", parms };
}

/** `wire/connect` from `output` (default 0) of `from` into `input` of `to`. */
export function wire(from: string, to: string, input = 0, output = 0): Command {
  return { type: "wire/connect", from: { node: from, output }, to: { node: to, input } };
}

export function display(path: string): Command {
  return { type: "flag/set", path, flag: "display", value: true };
}

export function bypass(path: string): Command {
  return { type: "flag/set", path, flag: "bypass", value: true };
}
