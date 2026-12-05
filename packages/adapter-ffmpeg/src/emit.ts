import type { NodeTypeRef, ParmValue } from "@lovely-nodes/core";

/**
 * What a node becomes in the command: a filter inside `-filter_complex`, a file read
 * with `-i`, or the file the result is written to.
 */
export type Emission =
  | { readonly kind: "filter"; readonly text: string }
  | { readonly kind: "input"; readonly file: string }
  | { readonly kind: "output"; readonly file: string };

/** Turns a node's parms into its emission. */
export type Emitter = (parms: Readonly<Record<string, ParmValue>>) => Emission;

/** How each node type becomes command text. Node types stay data; this table is the adapter's. */
export type EmitTable = Readonly<Record<NodeTypeRef, Emitter>>;

/** The generic filter emitter: `name=k=v:k=v` over the given parms, in that order. */
export function optionsFilter(filterName: string, parmNames: readonly string[]): Emitter {
  return (parms) => {
    const options: string[] = [];
    for (const name of parmNames) options.push(`${name}=${String(parms[name])}`);
    const text = options.length === 0 ? filterName : `${filterName}=${options.join(":")}`;
    return { kind: "filter", text };
  };
}

/** A file read with `-i`, named by the `file` parm. */
export function fileInput(): Emitter {
  return (parms) => ({ kind: "input", file: String(parms["file"]) });
}

/** A file written by the command, named by the `file` parm. */
export function fileOutput(): Emitter {
  return (parms) => ({ kind: "output", file: String(parms["file"]) });
}

export const ffmpegEmitters: EmitTable = {
  "ffmpeg::testsrc::v1": optionsFilter("testsrc2", ["size", "rate", "duration"]),
  "ffmpeg::input::v1": fileInput(),
  "ffmpeg::transpose::v1": optionsFilter("transpose", ["dir"]),
  "ffmpeg::hflip::v1": optionsFilter("hflip", []),
  "ffmpeg::vflip::v1": optionsFilter("vflip", []),
  "ffmpeg::output::v1": fileOutput(),
};

/** The emission for a node, or undefined when its type has no emitter in the table. */
export function emitNode(
  table: EmitTable,
  nodeType: NodeTypeRef,
  parms: Readonly<Record<string, ParmValue>>,
): Emission | undefined {
  const emitter = Object.hasOwn(table, nodeType) ? table[nodeType] : undefined;
  return emitter === undefined ? undefined : emitter(parms);
}
