// Running a compiled snippet over the elements of the first input. Pure from the
// outside: no input is ever changed; the result shares every column the snippet
// did not write. An error (a missing input, an attribute of the wrong type, a
// group on the detail, the loop limit) gives the first input back unchanged with
// the problem. Warnings (a missing parm, a missing other input) do not stop it.
//
// Changes to the geometry itself (`addpoint`, `setpointattrib`, `removeprim`, …)
// are queued while the elements run and applied after the last one, on top of the
// written attributes (run-edits.ts has the order): no element sees another's
// changes, and a run that fails changes nothing.
//
// `printf` output comes back as `log`: everything printed, split into lines.
import {
  elementCount,
  emptyGeometry,
  groupTableOf,
  isEveryElement,
  patternMask,
  withAttribute,
  withGroup,
  type ElementClass,
  type Geometry,
} from "../geometry/index.js";
import type { SnippetProgram } from "./compile.js";
import type { ProgramContext } from "./generate.js";
import { snippetError, type SnippetProblem, type SourceRange } from "./problems.js";
import { runClassFor } from "./run-class.js";
import { applyEdits } from "./run-edits.js";
import { prepareColumns } from "./run-columns.js";
import { parmValues, type ParmValue } from "./run-parms.js";
import { geometryEdits } from "./runtime-geometry.js";
import { HELPERS } from "./runtime-helpers.js";
import { pointSearch } from "./runtime-spatial.js";
import { LOG_TRUNCATED, LOOP_LIMIT_REACHED, MAX_LOG_LINES, limitMessage } from "./runtime-limits.js";
import { topologyCache } from "./runtime-topology.js";

export type RunOptions = {
  /**
   * Up to four inputs; the first is the one run over. An unconnected input is
   * `undefined`: reading it with `@opinputN_` warns and gives defaults.
   */
  readonly inputs: readonly (Geometry | undefined)[];
  readonly runOver: ElementClass;
  /** The node's own parms, read by `ch()` and its family. */
  readonly parms?: Readonly<Record<string, ParmValue>>;
  /** Loop iterations the whole run may take (all elements together). */
  readonly loopLimit?: number;
  /**
   * A group pattern (`patternMask`) of the run-over class: the snippet runs only for
   * the elements it selects; the others keep their values. Empty or absent: every
   * element. Ignored when running over detail.
   */
  readonly group?: string;
};

export type RunResult = {
  readonly geometry: Geometry;
  readonly problems: readonly SnippetProblem[];
  readonly log: readonly string[];
};

export const DEFAULT_LOOP_LIMIT = 100_000_000;

const START: SourceRange = { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } };

export function runSnippet(program: SnippetProgram, options: RunOptions): RunResult {
  const input = options.inputs[0];
  if (input === undefined) {
    return { geometry: emptyGeometry(), problems: [snippetError("the snippet needs an input geometry", START)], log: [] };
  }
  const runClass = runClassFor(options.runOver);
  const prepared = prepareColumns(program.bindings, options.inputs, runClass);
  if (prepared.type === "error") return { geometry: input, problems: prepared.problems, log: [] };
  const parms = parmValues(program.parms, options.parms ?? {});
  const warnings = [...prepared.warnings, ...parms.warnings];

  const log: string[] = [];
  const ctx: ProgramContext = {
    h: HELPERS,
    log,
    columns: prepared.columns,
    parmValues: parms.values,
    inputs: options.inputs,
    edits: geometryEdits(input),
    topology: topologyCache(options.inputs),
    pointSearch: pointSearch(),
    numpt: input.points.count,
    numprim: input.primitives.count,
    numelem: elementCount(input, runClass.elementClass),
    time: 0,
    frame: 0,
    timeInc: 0,
    loopLimit: options.loopLimit ?? DEFAULT_LOOP_LIMIT,
  };
  try {
    runClass.run(input, program.factory(ctx), groupMask(input, runClass.elementClass, options.group));
  } catch (error) {
    const message =
      error === LOOP_LIMIT_REACHED
        ? `loop limit reached (${ctx.loopLimit} iterations): is a loop endless?`
        : limitMessage(error) ?? `the snippet failed while running: ${error instanceof Error ? error.message : String(error)}`;
    return { geometry: input, problems: [...warnings, snippetError(message, START)], log: logLines(log) };
  }
  let geometry = input;
  for (const output of prepared.outputs) {
    if (output.type === "attribute") geometry = withAttribute(geometry, runClass.elementClass, output.name, output.finish());
    else if (runClass.elementClass !== "detail") geometry = withGroup(geometry, runClass.elementClass, output.name, output.finish());
  }
  geometry = applyEdits(geometry, ctx.edits);
  return { geometry, problems: warnings, log: logLines(log) };
}

function groupMask(input: Geometry, elementClass: ElementClass, group: string | undefined): Uint8Array | undefined {
  if (group === undefined || isEveryElement(group) || elementClass === "detail") return undefined;
  return patternMask(groupTableOf(input, elementClass), group);
}

/** All printed text split into lines (at most MAX_LOG_LINES and a note); a final newline does not make an empty line. */
function logLines(chunks: readonly string[]): string[] {
  const truncated = chunks[chunks.length - 1] === LOG_TRUNCATED;
  const text = (truncated ? chunks.slice(0, -1) : chunks).join("");
  const lines = text === "" ? [] : text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  if (lines.length > MAX_LOG_LINES) return [...lines.slice(0, MAX_LOG_LINES), `(log truncated after ${MAX_LOG_LINES} lines)`];
  return truncated ? [...lines, `(log truncated after ${MAX_LOG_LINES} printf calls)`] : lines;
}
