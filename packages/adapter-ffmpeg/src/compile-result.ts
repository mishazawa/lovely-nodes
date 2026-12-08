import type { NodeTypeRef, ParmValue, Path, Problem } from "@lovely-nodes/core";
import type { StreamProperties } from "./stream-properties.js";

/** Why a compile failed: a core `validate` problem upstream of the target, or one of the compiler's own. */
export type CompileProblem =
  | Problem
  | { readonly type: "no-target" }
  | { readonly type: "path-not-found"; readonly path: Path }
  | { readonly type: "loop"; readonly path: Path }
  | { readonly type: "no-emitter"; readonly path: Path; readonly nodeType: NodeTypeRef }
  /** The parm holds an expression, which this adapter does not evaluate (ADR 0023). */
  | { readonly type: "expression-unsupported"; readonly path: Path; readonly parm: string }
  /**
   * A target that gives the command nothing to map: a bypassed target that forwards
   * nothing (a bypassed source, or an empty input 0), or an output with no input wired.
   */
  | { readonly type: "nothing-to-compile"; readonly path: Path }
  /** The rewrite passes still changed the graph after `rounds` rounds; `pass` is the runaway (ADR 0011). */
  | { readonly type: "rewrite-limit"; readonly pass: string; readonly rounds: number }
  /**
   * A block end's `iterations` is not a whole number from 0 to `max` (ADR 0030), so the
   * compile cannot unroll the block. `value` is the parm as stored.
   */
  | { readonly type: "block-iterations"; readonly path: Path; readonly parm: string; readonly value: ParmValue | undefined; readonly max: number }
  /**
   * A node inside a block whose end runs 0 iterations is read from outside the block (or
   * is the target): with no iteration, there is no result to read. `end` is the block's end.
   */
  | { readonly type: "block-tap-without-iterations"; readonly path: Path; readonly end: Path }
  /**
   * Two blocks cross (each holds a begin or end of the other) instead of nesting, so
   * neither can be unrolled first. `path` is one block's end, `other` the member of the
   * other block inside it.
   */
  | { readonly type: "blocks-overlap"; readonly path: Path; readonly other: Path }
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
  /** The output that feeds it, by graph node (the original of a cloned copy). */
  readonly node: Path;
  readonly output: number;
  /** What the compiler inferred about the stream; empty when unknown. */
  readonly stream: StreamProperties;
};

/** Where an emitted filter instance comes from in the graph. */
export type FilterSource = {
  /** `node`: (part of) the node's own chain; `split`: inserted to fan out the node's `output`. */
  readonly role: "node" | "split";
  /** The graph node; for a cloned copy (`testsrc1_c1`), the node it was copied from. */
  readonly node: Path;
  /**
   * For a node a rewrite pass created (`hflip1_fused`): every node of the user's graph
   * it replaces, in chain order (ADR 0011). Absent for the user's own nodes.
   */
  readonly origins?: readonly Path[];
  readonly output?: number;
  /** One per input pad, in pad order. */
  readonly inputs: readonly PadSource[];
};

/**
 * Every filter instance in the command, keyed as ffmpeg names it in its log
 * (`crop@crop1`, `split@testsrc1_split`), back to the graph.
 */
export type SourceMap = Readonly<Record<string, FilterSource>>;

/**
 * Something about a compiled command worth knowing that doesn't stop it. Shaped like a
 * problem: a discriminant and the node it is about.
 */
export type CompileWarning = {
  /**
   * Several inputs of a node that reads them one after another (`concat`, `aconcat`)
   * share a file source through `split`, so ffmpeg queues the frames of every segment
   * still waiting to be read. `sources` are the file inputs upstream; `estimate`, when
   * the waiting segments' size, frame rate and duration are known, is
   * (waiting segments) × (frames per segment) × (bytes per frame, 8-bit 4:2:0),
   * with the first waiting segment's size and duration for the message.
   */
  readonly type: "split-buffering";
  readonly path: Path;
  readonly inputs: readonly number[];
  readonly sources: readonly Path[];
  readonly estimate?: { readonly bytes: number; readonly w: number; readonly h: number; readonly duration: number };
};

export type CompileResult =
  | {
      readonly ok: true;
      readonly args: readonly string[];
      readonly sourceMap: SourceMap;
      readonly warnings: readonly CompileWarning[];
    }
  | { readonly ok: false; readonly problems: readonly CompileProblem[] };
