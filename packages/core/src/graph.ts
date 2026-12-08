import type { NodeTypeRef } from "./node-type.js";
import type { Path } from "./path.js";

/**
 * Text a parm holds in place of a plain value (ADR 0023). What it means belongs to the
 * adapter; core reads only the parm references in it.
 */
export type Expression = { readonly expr: string };

/** A plain value, or an expression of any parm kind. */
export type ParmValue = number | string | boolean | Expression;

export function isExpression(value: ParmValue | undefined): value is Expression {
  return typeof value === "object";
}

/**
 * Missing means off. Display and bypass have meaning in core (one display node per
 * network; a bypassed node passes its input 0 through). Template and lock are marks
 * only: core stores, saves and undoes them, and the host gives them their meaning
 * (Houdini's template shows a node's result as a reference; lock freezes its output).
 */
export type Flags = {
  readonly display?: true;
  readonly bypass?: true;
  readonly template?: true;
  readonly lock?: true;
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
