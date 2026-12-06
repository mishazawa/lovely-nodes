import type { NodeTypeRef, ParmValue } from "@lovely-nodes/core";
import { escapeDrawtextText, escapeOptionValue } from "./filtergraph-escape.js";

/**
 * What a node becomes in the command: a filter inside `-filter_complex`, a file read
 * with `-i`, or the file the result is written to.
 */
export type Emission =
  | { readonly kind: "filter"; readonly text: string }
  | { readonly kind: "input"; readonly file: string }
  | { readonly kind: "output"; readonly file: string };

/** What an emitter knows about the node besides its parms. */
export type EmitContext = {
  /** How many streams reach the node's multi-input, in multi-input order (0 without one). */
  readonly multiInputs: number;
};

const NO_CONTEXT: EmitContext = { multiInputs: 0 };

/** Turns a node's parms (and, for a multi-input node, its stream count) into its emission. */
export type Emitter = (parms: Readonly<Record<string, ParmValue>>, context: EmitContext) => Emission;

/** How each node type becomes command text. Node types stay data; this table is the adapter's. */
export type EmitTable = Readonly<Record<NodeTypeRef, Emitter>>;

/**
 * The generic filter emitter: `name=k=v:k=v` over the given parms, in that order. Values
 * are escaped for filtergraph syntax, so expressions such as `min(iw,320)` stay whole.
 */
export function optionsFilter(filterName: string, parmNames: readonly string[]): Emitter {
  return (parms) => {
    const options: string[] = [];
    for (const name of parmNames) options.push(`${name}=${escapeOptionValue(String(parms[name]))}`);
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

/**
 * `trim` followed by `setpts=PTS-STARTPTS`, so the kept section starts at 0 downstream
 * (without it, the first frame keeps its old timestamp and players show a gap).
 */
export function trimFilter(): Emitter {
  const trim = optionsFilter("trim", ["start", "duration"]);
  return (parms, context) => {
    const emission = trim(parms, context);
    return emission.kind === "filter" ? { kind: "filter", text: `${emission.text},setpts=PTS-STARTPTS` } : emission;
  };
}

/** `drawtext` whose `text` parm is drawn literally: no `%{...}` expansion, no backslash escapes. */
export function drawtextFilter(): Emitter {
  const drawtext = optionsFilter("drawtext", ["text", "x", "y", "fontsize", "fontcolor"]);
  return (parms, context) => drawtext({ ...parms, text: escapeDrawtextText(String(parms["text"])) }, context);
}

/** An ffmpeg boolean option value: `1` for an on toggle, `0` for off. */
function toggleValue(value: ParmValue | undefined): string {
  return value === true ? "1" : "0";
}

/** `amix` over every stream of the multi-input: `amix=inputs=N:duration=…:normalize=0|1`. */
export function amixFilter(): Emitter {
  return (parms, context) => {
    const duration = escapeOptionValue(String(parms["duration"]));
    const normalize = toggleValue(parms["normalize"]);
    return { kind: "filter", text: `amix=inputs=${String(context.multiInputs)}:duration=${duration}:normalize=${normalize}` };
  };
}

/**
 * `concat` of every stream of the multi-input, one after another, as `video` video
 * streams and `audio` audio streams per segment: `concat=n=N:v=1:a=0` joins video clips.
 */
export function concatFilter(video: number, audio: number): Emitter {
  return (_parms, context) => ({
    kind: "filter",
    text: `concat=n=${String(context.multiInputs)}:v=${String(video)}:a=${String(audio)}`,
  });
}

export const ffmpegEmitters: EmitTable = {
  "ffmpeg::testsrc::v1": optionsFilter("testsrc2", ["size", "rate", "duration"]),
  "ffmpeg::input::v1": fileInput(),
  "ffmpeg::transpose::v1": optionsFilter("transpose", ["dir"]),
  "ffmpeg::hflip::v1": optionsFilter("hflip", []),
  "ffmpeg::vflip::v1": optionsFilter("vflip", []),
  "ffmpeg::output::v1": fileOutput(),
  "ffmpeg::scale::v1": optionsFilter("scale", ["w", "h"]),
  "ffmpeg::crop::v1": optionsFilter("crop", ["w", "h", "x", "y"]),
  "ffmpeg::trim::v1": trimFilter(),
  "ffmpeg::fps::v1": optionsFilter("fps", ["fps"]),
  "ffmpeg::overlay::v1": optionsFilter("overlay", ["x", "y"]),
  "ffmpeg::drawtext::v1": drawtextFilter(),
  "ffmpeg::sine::v1": optionsFilter("sine", ["frequency", "duration", "sample_rate"]),
  "ffmpeg::volume::v1": optionsFilter("volume", ["volume"]),
  "ffmpeg::amix::v1": amixFilter(),
  "ffmpeg::concat::v1": concatFilter(1, 0),
  "ffmpeg::aconcat::v1": concatFilter(0, 1),
};

/** The emission for a node, or undefined when its type has no emitter in the table. */
export function emitNode(
  table: EmitTable,
  nodeType: NodeTypeRef,
  parms: Readonly<Record<string, ParmValue>>,
  context: EmitContext = NO_CONTEXT,
): Emission | undefined {
  const emitter = Object.hasOwn(table, nodeType) ? table[nodeType] : undefined;
  return emitter === undefined ? undefined : emitter(parms, context);
}
