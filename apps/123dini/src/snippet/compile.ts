// The compiler's entry point: snippet source → a runnable program, or problems.
// preprocess → parse (`#pragma c++rawstring(s) 0|1` sets raw strings) → check →
// generate → build (cached, program-cache.ts). Problems of every stage come back
// as `SnippetProblem`s with ranges in the source the user wrote (mapped through
// the preprocessor's line map). Warnings never stop a compile; any error does.
// Nothing is thrown: a stage that fails anyway gives an internal-error problem.
import { check } from "./check.js";
import { generateProgram, type ProgramFactory } from "./generate.js";
import { parse } from "./parse.js";
import { preprocess, type Pragma, type PreprocessProblem } from "./preprocess.js";
import type { SnippetProblem, SourcePosition, SourceRange } from "./problems.js";
import { cachedFactory } from "./program-cache.js";
import { lineStartsOf } from "./text.js";
import type { BindingInfo, ParmUse } from "./typed.js";

export type CompileOptions = {
  /** Object-like macros defined before the first line. */
  defines?: Readonly<Record<string, string>>;
};

/** A compiled snippet: run it with `runSnippet`. Plain data plus the built function. */
export type SnippetProgram = {
  /** The attributes the snippet binds, in the order the program's columns follow. */
  readonly bindings: readonly BindingInfo[];
  /** The parms the snippet reads with `ch()`, in the order the program's parm values follow. */
  readonly parms: readonly ParmUse[];
  /** The generated JS body (for inspection and debugging). */
  readonly js: string;
  readonly factory: ProgramFactory;
};

export type CompileResult =
  | { readonly ok: true; readonly program: SnippetProgram; readonly problems: readonly SnippetProblem[] }
  | { readonly ok: false; readonly problems: readonly SnippetProblem[] };

export function compileSnippet(source: string, options: CompileOptions = {}): CompileResult {
  try {
    return compileStages(source, options);
  } catch (error) {
    // A bug, or a limit no stage reports itself (a macro expanding past the stack).
    const message = `internal compiler error: ${error instanceof Error ? error.message : String(error)}`;
    const start: SourcePosition = { line: 1, column: 1, offset: 0 };
    return { ok: false, problems: [{ severity: "error", message, range: { start, end: start } }] };
  }
}

function compileStages(source: string, options: CompileOptions): CompileResult {
  const lineStarts = lineStartsOf(source);
  const pre = preprocess(source, options.defines === undefined ? {} : { defines: options.defines });
  const problems: SnippetProblem[] = pre.problems.map((p) => preprocessProblem(p, lineStarts, source.length));
  const cppRawStrings = rawStringsPragma(pre.pragmas);
  const parsed = parse(pre.text, cppRawStrings === undefined ? {} : { cppRawStrings });
  const mapRange = (range: SourceRange): SourceRange => ({
    start: mapPosition(range.start, pre.lineMap, lineStarts, source.length),
    end: mapPosition(range.end, pre.lineMap, lineStarts, source.length),
  });
  problems.push(...parsed.problems.map((p) => ({ ...p, range: mapRange(p.range) })));
  if (hasErrors(problems)) return { ok: false, problems };

  const checked = check(parsed.program);
  problems.push(...checked.problems.map((p) => ({ ...p, range: mapRange(p.range) })));
  if (hasErrors(problems)) return { ok: false, problems };

  const bindings = checked.program.bindings.map((b) => ({ ...b, range: mapRange(b.range) }));
  const parms = checked.program.parms.map((p) => ({ ...p, range: mapRange(p.range) }));
  const js = generateProgram(checked.program);
  const factory = cachedFactory(js);
  return { ok: true, program: { bindings, parms, js, factory }, problems };
}

function hasErrors(problems: readonly SnippetProblem[]): boolean {
  return problems.some((p) => p.severity === "error");
}

/** The last `#pragma c++rawstring(s)` setting: no argument or nonzero turns raw strings on, 0 off. */
function rawStringsPragma(pragmas: readonly Pragma[]): boolean | undefined {
  let setting: boolean | undefined;
  for (const pragma of pragmas) {
    if (pragma.name !== "c++rawstrings" && pragma.name !== "c++rawstring") continue;
    const arg = pragma.args.trim();
    setting = arg === "" || Number(arg) !== 0;
  }
  return setting;
}

function sourcePosition(line: number, column: number, lineStarts: readonly number[], length: number): SourcePosition {
  const safeLine = Math.min(Math.max(line, 1), lineStarts.length);
  const start = lineStarts[safeLine - 1] ?? 0;
  const next = lineStarts[safeLine] ?? length + 1;
  const offset = Math.min(start + Math.max(column, 1) - 1, Math.max(next - 1, start), length);
  return { line: safeLine, column: offset - start + 1, offset };
}

function mapPosition(p: SourcePosition, lineMap: readonly number[], lineStarts: readonly number[], length: number): SourcePosition {
  const line = lineMap[p.line - 1] ?? p.line;
  return sourcePosition(line, p.column, lineStarts, length);
}

function preprocessProblem(p: PreprocessProblem, lineStarts: readonly number[], length: number): SnippetProblem {
  const at = sourcePosition(p.line === 0 ? 1 : p.line, p.column === 0 ? 1 : p.column, lineStarts, length);
  return { severity: p.severity, message: p.message, range: { start: at, end: at } };
}
