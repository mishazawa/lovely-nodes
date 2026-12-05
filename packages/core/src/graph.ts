import type { NodeTypeRef } from "./node-type.js";
import type { Path } from "./path.js";

/** Stage 1 parm values; expressions arrive later as an added object form. */
export type ParmValue = number | string | boolean;

/** Missing means off. */
export type Flags = {
  readonly display?: true;
  readonly bypass?: true;
};

export type FlagName = keyof Flags;

export type GraphNode = {
  readonly type: NodeTypeRef;
  readonly parms: Readonly<Record<string, ParmValue>>;
  readonly flags: Flags;
};

export type OutputRef = { readonly node: Path; readonly output: number };
export type InputRef = { readonly node: Path; readonly input: number };

/** Identified by its `to` end: an input takes at most one wire. */
export type Wire = { readonly from: OutputRef; readonly to: InputRef };

/**
 * The whole document: a flat table of nodes keyed by path and a flat list of
 * wires, kept sorted by their `to` end. The root network `/` is implicit.
 */
export type Graph = {
  readonly nodes: Readonly<Record<Path, GraphNode>>;
  readonly wires: readonly Wire[];
};

export function emptyGraph(): Graph {
  return { nodes: {}, wires: [] };
}
