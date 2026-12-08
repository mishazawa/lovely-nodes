import { nameOf, type LoadError } from "@lovely-nodes/core";
import type { CompileProblem, CompileWarning } from "@lovely-nodes/adapter-ffmpeg";
import { describeProblem, type EditorSectionError, type SceneLoadResult } from "@lovely-nodes/editor";

/** A short human sentence for why a scene file's editor section was not read. */
export function describeEditorSectionError(error: EditorSectionError): string {
  switch (error.type) {
    case "not-an-object":
      return "the editor section is not a JSON object";
    case "unknown-version":
      return "the editor section has a missing or invalid version";
    case "newer-version":
      return `editor section version ${error.version} is newer than this playground`;
  }
}

/** Why a scene file (or a bare graph) did not load cleanly, on one line. */
export function describeSceneLoadFailure(failure: Extract<SceneLoadResult, { ok: false }>): string {
  return failure.failed === "graph" ? describeLoadErrors(failure.errors) : describeEditorSectionError(failure.error);
}

/** A short human sentence for why a graph file was rejected. */
export function describeLoadError(error: LoadError): string {
  switch (error.type) {
    case "not-json":
      return "not a JSON object";
    case "wrong-format":
      return 'not a lovely-nodes graph (expected "format": "lovely-nodes")';
    case "unknown-version":
      return "missing or invalid format version";
    case "newer-version":
      return `format version ${error.version} is newer than this playground`;
    case "malformed":
      return `${error.at === "" ? "document" : error.at}: expected ${error.expected}`;
    case "bad-path":
      return `bad node path "${error.path}"`;
    case "missing-parent":
      return `${error.path}: parent ${error.parent} does not exist`;
    case "duplicate-input-wire":
      return `two wires into ${error.to.node} input ${error.to.input}`;
    case "multi-input-gap":
      return `${error.node}: multi-input has no wire at input ${error.input}`;
    case "missing-wire-node":
      return `a wire's ${error.end} end refers to missing node ${error.node}`;
  }
}

/** All load errors on one line, the first few in full. */
export function describeLoadErrors(errors: readonly LoadError[], limit = 3): string {
  const shown = errors.slice(0, limit).map(describeLoadError);
  const more = errors.length - shown.length;
  return more > 0 ? `${shown.join("; ")}; and ${more} more` : shown.join("; ");
}

/** One line per compile problem, prefixed with the node's name when it has one. */
export function describeCompileProblem(problem: CompileProblem): string {
  switch (problem.type) {
    case "no-target":
      return "no display node to compile";
    case "path-not-found":
      return `${problem.path}: not found`;
    case "rewrite-limit":
      return `rewrite pass ${problem.pass} still changed the graph after ${String(problem.rounds)} rounds`;
    default:
      return `${nameOf(problem.path)}: ${compileProblemText(problem)}`;
  }
}

/** A compile problem that is about one node. */
export type NodeCompileProblem = Exclude<CompileProblem, { type: "no-target" | "path-not-found" | "rewrite-limit" }>;

/** What is wrong with the node of a compile problem, without its name. */
export function compileProblemText(problem: NodeCompileProblem): string {
  switch (problem.type) {
    case "loop":
      return "part of a loop";
    case "no-emitter":
      return `${problem.nodeType} has no ffmpeg filter`;
    case "nothing-to-compile":
      return "nothing to compile: no input reaches it, or it is bypassed with nothing to pass through";
    case "misplaced-output":
      return "an output node only writes a file; it can't feed other nodes";
    case "stream-mismatch":
      return describeStreamMismatch(problem);
    case "block-iterations":
      return `${problem.parm} must be a whole number from 0 to ${String(problem.max)}`;
    case "block-tap-without-iterations":
      return `read outside its block, but ${nameOf(problem.end)} runs 0 iterations`;
    case "blocks-overlap":
      return `its block crosses the block of ${nameOf(problem.other)} instead of nesting`;
    default:
      return describeProblem(problem);
  }
}

type StreamMismatch = Extract<CompileProblem, { type: "stream-mismatch" }>;

/** `input 2 (crop1) is 160x120, input 0 (hflip2) is 320x240`, in the property's own words. */
function describeStreamMismatch(problem: StreamMismatch): string {
  const { reference } = problem;
  const segment = (input: number, source: string): string => `input ${String(input)} (${nameOf(source)})`;
  const state = (value: string): string => {
    if (problem.property === "sar") return `has pixel aspect ${value}`;
    if (problem.property === "fps") return `runs at ${value} fps`;
    return `is ${value}`;
  };
  return `${segment(problem.input, problem.source)} ${state(problem.value)}, ${segment(reference.input, reference.source)} ${state(reference.value)}`;
}

/** `0–3` for a run of inputs, `0, 2` otherwise. */
function describeInputs(inputs: readonly number[]): string {
  const first = inputs[0];
  const last = inputs[inputs.length - 1];
  if (first === undefined || last === undefined) return "";
  const contiguous = inputs.every((input, index) => input === first + index);
  return contiguous && inputs.length > 2 ? `${String(first)}–${String(last)}` : inputs.join(", ");
}

/** A byte count in GB (10^9), one decimal. */
function gigabytes(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/**
 * `concat1: inputs 0–3 share source input1 through split; ffmpeg buffers waiting segments
 * in memory (≈ 4.5 GB for 1920x1080, 60 s)`.
 */
export function describeCompileWarning(warning: CompileWarning): string {
  return `${nameOf(warning.path)}: ${compileWarningText(warning)}`;
}

/** What a compile warning says about its node, without the node's name. */
export function compileWarningText(warning: CompileWarning): string {
  const sources = warning.sources.map(nameOf).join(", ");
  const shared = `inputs ${describeInputs(warning.inputs)} share source ${sources} through split`;
  const { estimate } = warning;
  const amount =
    estimate === undefined
      ? ""
      : ` (≈ ${gigabytes(estimate.bytes)} for ${String(estimate.w)}x${String(estimate.h)}, ${String(estimate.duration)} s)`;
  return `${shared}; ffmpeg buffers waiting segments in memory${amount}`;
}
