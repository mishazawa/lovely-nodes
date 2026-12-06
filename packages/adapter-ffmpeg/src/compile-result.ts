import type { NodeTypeRef, Path, Problem } from "@lovely-nodes/core";
import type { StreamProperties } from "./stream-properties.js";

/** Why a compile failed: a core `validate` problem upstream of the target, or one of the compiler's own. */
export type CompileProblem =
  | Problem
  | { readonly type: "no-target" }
  | { readonly type: "path-not-found"; readonly path: Path }
  | { readonly type: "loop"; readonly path: Path }
  | { readonly type: "no-emitter"; readonly path: Path; readonly nodeType: NodeTypeRef }
  /**
   * A target that gives the command nothing to map: a bypassed target that forwards
   * nothing (a bypassed source, or an empty input 0), or an output with no input wired.
   */
  | { readonly type: "nothing-to-compile"; readonly path: Path }
  /** A file writer that is not the target; it has no output to feed anything with. */
  | { readonly type: "misplaced-output"; readonly path: Path }
  /**
   * Two streams into a node that needs them alike (`concat`'s segments) differ in a known
   * property. `value` and `reference.value` are written as in ffmpeg: `160x120`, `1:1`, `25`.
   */
  | {
      readonly type: "stream-mismatch";
      readonly path: Path;
      readonly property: "size" | "sar" | "fps";
      readonly input: number;
      readonly source: Path;
      readonly value: string;
      readonly reference: { readonly input: number; readonly source: Path; readonly value: string };
    };

/** What feeds one input pad of an emitted filter. */
export type PadSource = {
  /** The node input this pad stands for (the flat index, ADR 0008); 0 for a split. */
  readonly input: number;
  /** The output that feeds it, by graph node. */
  readonly node: Path;
  readonly output: number;
  /** What the compiler inferred about the stream; empty when unknown. */
  readonly stream: StreamProperties;
};

/** Where an emitted filter instance comes from in the graph. */
export type FilterSource = {
  /** `node`: (part of) the node's own chain; `split`: inserted to fan out the node's `output`. */
  readonly role: "node" | "split";
  readonly node: Path;
  readonly output?: number;
  /** One per input pad, in pad order. */
  readonly inputs: readonly PadSource[];
};

/**
 * Every filter instance in the command, keyed as ffmpeg names it in its log
 * (`crop@crop1`, `split@testsrc1_split`), back to the graph.
 */
export type SourceMap = Readonly<Record<string, FilterSource>>;

export type CompileResult =
  | { readonly ok: true; readonly args: readonly string[]; readonly sourceMap: SourceMap }
  | { readonly ok: false; readonly problems: readonly CompileProblem[] };
