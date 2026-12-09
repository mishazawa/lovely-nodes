// Parm expressions (ADR 0002, "ch() and parm expressions"): one expression of the
// snippet language, evaluated once to an int, a float or a string. The same
// preprocessor, parser, checker and generator as a snippet, in the checker's
// "expression" context: no attributes (there is no geometry to read) and no
// `ch()` (a parm is read with lovely-nodes' `(ch path)`, which the cook
// substitutes before the text gets here). Never throws: problems are data.
import { checkExpression } from "./check-expression.js";
import { createCheckState } from "./check-state.js";
import { hasErrors, preprocessSource, type CompileOptions } from "./compile.js";
import { EXPRESSION_FUNCTIONS } from "./functions-library.js";
import { generateExpressionProgram, type ProgramContext } from "./generate.js";
import { parseExpressionText } from "./parse.js";
import { snippetError, type SnippetProblem, type SourceRange } from "./problems.js";
import { cachedExpressionFactory } from "./program-cache.js";
import { geometryEdits } from "./runtime-geometry.js";
import { HELPERS } from "./runtime-helpers.js";
import { limitMessage } from "./runtime-limits.js";
import { topologyCache } from "./runtime-topology.js";
import { pointSearch } from "./runtime-spatial.js";
import { typeName } from "./types.js";

export type ExpressionValue =
  | { readonly type: "int"; readonly value: number }
  | { readonly type: "float"; readonly value: number }
  | { readonly type: "string"; readonly value: string };

export type ExpressionResult =
  | { readonly ok: true; readonly value: ExpressionValue; readonly problems: readonly SnippetProblem[] }
  | { readonly ok: false; readonly problems: readonly SnippetProblem[] };

const START: SourceRange = { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } };

export function evaluateExpression(text: string, options: CompileOptions = {}): ExpressionResult {
  try {
    return evaluateStages(text, options);
  } catch (error) {
    const message = `internal compiler error: ${error instanceof Error ? error.message : String(error)}`;
    return { ok: false, problems: [snippetError(message, START)] };
  }
}

function evaluateStages(text: string, options: CompileOptions): ExpressionResult {
  const pre = preprocessSource(text, options);
  const problems: SnippetProblem[] = [...pre.problems];
  const parsed = parseExpressionText(pre.text, pre.cppRawStrings === undefined ? {} : { cppRawStrings: pre.cppRawStrings });
  problems.push(...parsed.problems.map((p) => ({ ...p, range: pre.mapRange(p.range) })));
  if (parsed.expression === null || hasErrors(problems)) return { ok: false, problems };

  const state = createCheckState(EXPRESSION_FUNCTIONS, "expression");
  const typed = checkExpression(state, parsed.expression);
  problems.push(...state.problems.map((p) => ({ ...p, range: pre.mapRange(p.range) })));
  if (hasErrors(problems)) return { ok: false, problems };
  const type = typed.valueType.type;
  if (type !== "int" && type !== "float" && type !== "string") {
    const message = `a parm expression gives an int, a float or a string, not ${typeName(typed.valueType)}`;
    return { ok: false, problems: [...problems, snippetError(message, pre.mapRange(parsed.expression.range))] };
  }

  const factory = cachedExpressionFactory(generateExpressionProgram(typed));
  let value: unknown;
  try {
    value = factory(expressionContext())();
  } catch (error) {
    const message =
      limitMessage(error) ?? `the expression failed while running: ${error instanceof Error ? error.message : String(error)}`;
    return { ok: false, problems: [...problems, snippetError(message, START)] };
  }
  if (type === "string") return { ok: true, value: { type, value: String(value) }, problems };
  return { ok: true, value: { type, value: Number(value) }, problems };
}

/** A context with nothing to read: an expression runs once, over no geometry. */
function expressionContext(): ProgramContext {
  return {
    h: HELPERS,
    log: [],
    columns: [],
    parmValues: [],
    inputs: [],
    edits: geometryEdits(undefined),
    topology: topologyCache([]),
    pointSearch: pointSearch(),
    numpt: 0,
    numprim: 0,
    numelem: 0,
    time: 0,
    frame: 0,
    timeInc: 0,
    loopLimit: 0,
  };
}
