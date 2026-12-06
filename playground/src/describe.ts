import { nameOf, type LoadError } from "@lovely-nodes/core";
import type { CompileProblem } from "@lovely-nodes/adapter-ffmpeg";
import { describeProblem } from "@lovely-nodes/editor";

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
    case "loop":
      return `${nameOf(problem.path)}: part of a loop`;
    case "no-emitter":
      return `${nameOf(problem.path)}: ${problem.nodeType} has no ffmpeg filter`;
    case "nothing-to-compile":
      return `${nameOf(problem.path)}: bypassed with nothing to pass through`;
    case "misplaced-output":
      return `${nameOf(problem.path)}: an output node only writes a file; it can't feed other nodes`;
    case "stream-mismatch":
      return `${nameOf(problem.path)}: ${describeStreamMismatch(problem)}`;
    default:
      return `${nameOf(problem.path)}: ${describeProblem(problem)}`;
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
