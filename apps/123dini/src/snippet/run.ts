// Running a compiled snippet over the elements of the first input. Pure from the
// outside: the input is never changed; the result shares every column the snippet
// did not write. A problem (a missing input, an attribute of the wrong type, an
// unsupported class) gives the input back unchanged with the problem.
//
// `printf` output comes back as `log`: everything printed, split into lines.
import { elementCount, emptyGeometry, withAttribute, type ElementClass, type Geometry } from "../geometry/index.js";
import type { SnippetProgram } from "./compile.js";
import type { ProgramContext } from "./generate.js";
import { snippetError, type SnippetProblem, type SourceRange } from "./problems.js";
import { runClassFor } from "./run-class.js";
import { prepareColumns } from "./run-columns.js";
import { HELPERS } from "./runtime-helpers.js";

export type RunOptions = {
  readonly inputs: readonly Geometry[];
  readonly runOver: ElementClass;
  /** The node's own parms, for `ch()` (wave 3). */
  readonly parms?: Readonly<Record<string, number | string | boolean>>;
};

export type RunResult = {
  readonly geometry: Geometry;
  readonly problems: readonly SnippetProblem[];
  readonly log: readonly string[];
};

const START: SourceRange = { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } };

export function runSnippet(program: SnippetProgram, options: RunOptions): RunResult {
  const input = options.inputs[0];
  if (input === undefined) {
    return { geometry: emptyGeometry(), problems: [snippetError("the snippet needs an input geometry", START)], log: [] };
  }
  const runClass = runClassFor(options.runOver);
  if (runClass === undefined) {
    return unchanged(input, [snippetError(`running over ${options.runOver} is not supported yet`, START)], []);
  }
  const prepared = prepareColumns(program.bindings, input, runClass.elementClass);
  if (prepared.type === "error") return unchanged(input, prepared.problems, []);

  const log: string[] = [];
  const ctx: ProgramContext = {
    h: HELPERS,
    log,
    columns: prepared.columns,
    numpt: input.points.count,
    numprim: input.primitives.count,
    numvtx: input.vertices.count,
    numelem: elementCount(input, runClass.elementClass),
    time: 0,
    frame: 0,
    timeInc: 0,
  };
  try {
    runClass.run(input, program.factory(ctx));
  } catch (error) {
    const message = `the snippet failed while running: ${error instanceof Error ? error.message : String(error)}`;
    return unchanged(input, [snippetError(message, START)], logLines(log));
  }
  let geometry = input;
  for (const output of prepared.outputs) {
    geometry = withAttribute(geometry, runClass.elementClass, output.name, output.finish());
  }
  return { geometry, problems: [], log: logLines(log) };
}

function unchanged(input: Geometry, problems: readonly SnippetProblem[], log: readonly string[]): RunResult {
  return { geometry: input, problems, log };
}

/** All printed text split into lines; a final newline does not make an empty line. */
function logLines(chunks: readonly string[]): string[] {
  const text = chunks.join("");
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}
