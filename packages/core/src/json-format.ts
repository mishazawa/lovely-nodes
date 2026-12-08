import type { NodeTypeRef } from "./node-type.js";
import type { Path } from "./path.js";
import type { ParmValue } from "./graph.js";

/** The `format` marker every saved document carries. */
export const FORMAT_MARKER = "lovely-nodes";

/** The format version `saveGraph` writes and `loadGraph` migrates up to. */
export const FORMAT_VERSION = 1;

export type SavedNode = {
  readonly type: NodeTypeRef;
  readonly parms: Readonly<Record<string, ParmValue>>;
  /** Left out when no flag is on. */
  readonly flags?: { readonly display?: true; readonly bypass?: true; readonly template?: true; readonly lock?: true };
};

export type SavedWire = {
  readonly from: { readonly node: Path; readonly output: number };
  readonly to: { readonly node: Path; readonly input: number };
};

/** The JSON document of format v1, as `saveGraph` returns it (the caller stringifies). */
export type GraphDocument = {
  readonly format: typeof FORMAT_MARKER;
  readonly version: number;
  readonly nodes: Readonly<Record<Path, SavedNode>>;
  readonly wires: readonly SavedWire[];
};
