// Test helpers for the checker, generator and runtime: compile and run small
// snippets, read results back as plain values. Used by *.test.ts files only.
// Failures throw (this file is not a test, so it does not import the runner).
import {
  attributeRowCount,
  geometryFromArrays,
  readAttributeRow,
  type AttributeValue,
  type Geometry,
} from "../geometry/index.js";
import { check } from "./check.js";
import { compileSnippet, type SnippetProgram } from "./compile.js";
import { parse } from "./parse.js";
import type { SnippetProblem } from "./problems.js";
import { runSnippet, type RunResult } from "./run.js";
import type { TExpr } from "./typed.js";
import { typeName } from "./types.js";

/** One point at the origin. */
export function onePoint(): Geometry {
  return geometryFromArrays({ points: [[0, 0, 0]] });
}

/** Compiles `source`, failing the test with the problems if it does not compile. */
export function compileOk(source: string): SnippetProgram {
  const result = compileSnippet(source);
  if (!result.ok) throw new Error(`expected to compile: ${source}\n${result.problems.map((p) => p.message).join("\n")}`);
  return result.program;
}

/** Runs `source` over the points of `geometry` (one point by default). */
export function run(source: string, geometry: Geometry = onePoint()): RunResult {
  const result = runSnippet(compileOk(source), { inputs: [geometry], runOver: "point" });
  if (result.problems.length > 0) throw new Error(`run problems: ${result.problems.map((p) => p.message).join("; ")}`);
  return result;
}

/** The value of point attribute `name` on point `row` after running `source`. */
export function pointValue(source: string, name: string, row = 0, geometry?: Geometry): AttributeValue {
  const attribute = run(source, geometry).geometry.points.attributes.get(name);
  if (attribute === undefined) throw new Error(`no point attribute ${name}`);
  return readAttributeRow(attribute, row);
}

/** Every row of point attribute `name` after running `source`. */
export function pointColumn(source: string, name: string, geometry?: Geometry): AttributeValue[] {
  const attribute = run(source, geometry).geometry.points.attributes.get(name);
  if (attribute === undefined) throw new Error(`no point attribute ${name}`);
  return Array.from({ length: attributeRowCount(attribute) }, (_, row) => readAttributeRow(attribute, row));
}

/** What `printf` printed when running `source` on one point. */
export function printed(source: string): readonly string[] {
  return run(source).log;
}

/** Problems of compiling `source` (warnings included). */
export function problemsOf(source: string): readonly SnippetProblem[] {
  return compileSnippet(source).problems;
}

/** Error messages of compiling `source`. */
export function errorsOf(source: string): string[] {
  return problemsOf(source)
    .filter((p) => p.severity === "error")
    .map((p) => p.message);
}

/** The typed expression of the last statement of `source` (an expression statement). */
export function typedLast(source: string): TExpr {
  const parsed = parse(source);
  const checked = check(parsed.program);
  const errors = [...parsed.problems, ...checked.problems].filter((p) => p.severity === "error");
  if (errors.length > 0) throw new Error(`expected no errors: ${errors.map((p) => p.message).join("; ")}`);
  const last = checked.program.body[checked.program.body.length - 1];
  if (last?.type !== "expression") throw new Error("the last statement is not an expression");
  return last.expression;
}

/** The type name of the last expression statement of `source`. */
export function typeOfLast(source: string): string {
  return typeName(typedLast(source).valueType);
}

/** Rounds float32 noise away: values as stored in columns, compared to a few decimals. */
export function rounded(value: AttributeValue, digits = 5): AttributeValue {
  const round = (x: number): number => Number(x.toFixed(digits));
  if (typeof value === "number") return round(value);
  if (typeof value === "string") return value;
  return value.map(round);
}
