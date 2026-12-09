// The preprocessor of the snippet language, as vcc's (SideFX docs `vex/vcc`,
// `vex/pragmas`): line continuations, `#define`/`#undef`, conditionals, `#include
// <math.h>` (a no-op: math macros are always defined), `#pragma`, `#error`, and
// macro expansion in the text.
//
// Output lines stay aligned with source lines: a directive becomes an empty line,
// a line joined to the one before by `\` leaves an empty line in its place, and a
// macro call spread over several lines is followed by the newlines it consumed
// (the expansion sits on the call's first line, the text after `)` on its own).
// So `lineMap` is the identity today; it exists so later changes can break that.
// Columns are exact only on lines without continuations or expanded macros.
//
// Comments in the text pass through unchanged (the lexer skips them); comments in
// directives and inside macro call arguments become a single space. Directives
// and macros are never seen inside comments or string literals (`'…'`, `"…"`,
// `r"…"`, `R"delim(…)delim"`; raw strings are recognized whether or not
// `#pragma c++rawstrings` is set).
//
// Extensions beyond what the vcc docs list: `#elif` (as C), `<<`, `>>` and `?:`
// in `#if`. Not supported: variadic macros, `#line`, `#include` of any file but
// math.h.
import { parseDefine } from "./preprocess-define.js";
import { expandMacros } from "./preprocess-expand.js";
import { evaluateCondition } from "./preprocess-expr.js";
import { objectMacro, predefinedMacros, sameDefinition, type Macro } from "./preprocess-macros.js";
import {
  CODE,
  isPunct,
  nextSignificant,
  spell,
  tokenizeLine,
  trimBlanks,
  type LexState,
  type PpToken,
} from "./preprocess-tokens.js";

export type PreprocessProblem = {
  severity: "error" | "warning";
  message: string;
  /** 1-based source line; 0 for problems in `options.defines`. */
  line: number;
  /** 1-based column; 0 for problems in `options.defines`. */
  column: number;
};

export type Pragma = { name: string; args: string; line: number };

export type PreprocessOptions = {
  /** Object-like macros defined before the first line, as `-D NAME=value`. */
  defines?: Readonly<Record<string, string>>;
};

export type PreprocessResult = {
  text: string;
  /** `lineMap[i]` is the 1-based source line of output line `i + 1`. */
  lineMap: number[];
  problems: PreprocessProblem[];
  /** Pragmas of active regions, in order; removed from `text`. */
  pragmas: Pragma[];
};

/** A source line with the lines joined to it by `\` continuations. */
type LogicalLine = { text: string; line: number; span: number };

type Conditional = {
  line: number;
  column: number;
  /** Whether the enclosing region is emitted. */
  parentActive: boolean;
  /** Whether some branch so far was taken (later #elif/#else are skipped). */
  taken: boolean;
  /** Whether the current branch is emitted. */
  active: boolean;
  sawElse: boolean;
};

type State = {
  macros: Map<string, Macro>;
  conditionals: Conditional[];
  problems: PreprocessProblem[];
  pragmas: Pragma[];
};

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CONDITIONAL_DIRECTIVES: ReadonlySet<string> = new Set(["if", "ifdef", "ifndef", "elif", "else", "endif"]);

export function preprocess(source: string, options: PreprocessOptions = {}): PreprocessResult {
  const physical = source.replace(/\r\n?/g, "\n").split("\n");
  const logical = joinContinuations(physical);
  const state: State = { macros: predefinedMacros(), conditionals: [], problems: [], pragmas: [] };
  addOptionDefines(state, options.defines ?? {});

  const output: string[] = [];
  let pending: PpToken[] = [];
  const flush = (): void => {
    if (pending.length === 0) return;
    output.push(spell(expandMacros(pending, state.macros, state.problems)));
    pending = [];
  };

  let lexState: LexState = CODE;
  let index = 0;
  while (index < logical.length) {
    const entry = logical[index]!;
    if (lexState.type === "code" && /^[ \t\f\v]*#/.test(entry.text)) {
      flush();
      const directive = gatherDirective(logical, index);
      output.push("\n".repeat(directive.span));
      handleDirective(state, directive.tokens, entry.line);
      index += directive.lineCount;
      continue;
    }
    const lexed = tokenizeLine(entry.text, entry.line, lexState);
    lexState = lexed.state;
    if (isActive(state.conditionals)) {
      for (const token of lexed.tokens) pending.push(token); // a spread overflows the stack on a very long line
      for (let n = 0; n < entry.span; n++) {
        pending.push({ type: "newline", text: "\n", line: entry.line + n, column: entry.text.length + 1 });
      }
    } else {
      output.push("\n".repeat(entry.span));
    }
    index += 1;
  }
  flush();

  for (const open of state.conditionals) {
    state.problems.push({ severity: "error", message: "#if without #endif", line: open.line, column: open.column });
  }

  // Every source line was written with a newline after it; the last one has none.
  const text = output.join("").slice(0, -1);
  const lineMap: number[] = [];
  for (let line = 1; line <= physical.length; line++) lineMap.push(line);
  return { text, lineMap, problems: state.problems, pragmas: state.pragmas };
}

/** Joins lines ending in `\` with the next line (C's line splicing). */
function joinContinuations(lines: readonly string[]): LogicalLine[] {
  const logical: LogicalLine[] = [];
  let index = 0;
  while (index < lines.length) {
    let text = lines[index]!;
    let span = 1;
    while (text.endsWith("\\") && index + span < lines.length) {
      text = text.slice(0, -1) + lines[index + span]!;
      span += 1;
    }
    logical.push({ text, line: index + 1, span });
    index += span;
  }
  return logical;
}

/**
 * The tokens of the directive starting at `logical[index]`, comments replaced by
 * spaces. A block comment left open takes the following lines into the directive.
 */
function gatherDirective(
  logical: readonly LogicalLine[],
  index: number,
): { tokens: PpToken[]; span: number; lineCount: number } {
  const first = logical[index]!;
  let lexed = tokenizeLine(first.text, first.line, CODE);
  const tokens: PpToken[] = [...lexed.tokens];
  let span = first.span;
  let lineCount = 1;
  while (lexed.state.type === "blockComment" && index + lineCount < logical.length) {
    const next = logical[index + lineCount]!;
    lexed = tokenizeLine(next.text, next.line, lexed.state);
    tokens.push({ type: "space", text: " ", line: next.line, column: 1 }, ...lexed.tokens);
    span += next.span;
    lineCount += 1;
  }
  const withoutComments = tokens.map((token) =>
    token.type === "comment" ? { ...token, type: "space" as const, text: " " } : token,
  );
  return { tokens: withoutComments, span, lineCount };
}

function isActive(conditionals: readonly Conditional[]): boolean {
  const top = conditionals[conditionals.length - 1];
  return top === undefined || top.active;
}

function report(state: State, severity: "error" | "warning", message: string, line: number, column: number): void {
  state.problems.push({ severity, message, line, column });
}

function addOptionDefines(state: State, defines: Readonly<Record<string, string>>): void {
  for (const [name, value] of Object.entries(defines)) {
    if (!IDENTIFIER.test(name) || name === "defined") {
      report(state, "error", `invalid macro name '${name}' in defines`, 0, 0);
      continue;
    }
    state.macros.set(name, objectMacro(name, value));
  }
}

function handleDirective(state: State, tokens: readonly PpToken[], line: number): void {
  const hashIndex = nextSignificant(tokens, 0);
  const hash = tokens[hashIndex]!;
  const column = hash.column;
  const active = isActive(state.conditionals);
  if (!isPunct(hash, "#")) {
    if (active) report(state, "error", `unknown directive '${hash.text}'`, line, column);
    return;
  }
  const nameIndex = nextSignificant(tokens, hashIndex + 1);
  const nameToken = tokens[nameIndex];
  if (nameToken === undefined) return; // `#` alone: the null directive
  const name = nameToken.type === "ident" ? nameToken.text : "";
  const rest = tokens.slice(nameIndex + 1);
  const at: DirectiveAt = { line, column, endColumn: (tokens[tokens.length - 1]?.column ?? column) + 1 };

  if (CONDITIONAL_DIRECTIVES.has(name)) {
    handleConditional(state, name, rest, at);
    return;
  }
  if (!active) return; // skipped region: only conditionals matter, even unknown directives are ignored

  switch (name) {
    case "define":
      handleDefine(state, rest, at);
      return;
    case "undef": {
      const macroName = expectMacroName(state, "undef", rest, at);
      if (macroName !== undefined) state.macros.delete(macroName);
      return;
    }
    case "include":
      handleInclude(state, rest, at);
      return;
    case "pragma": {
      const text = spell(trimBlanks(rest)).replace(/\s+/g, " ");
      const space = text.indexOf(" ");
      state.pragmas.push(
        space < 0 ? { name: text, args: "", line } : { name: text.slice(0, space), args: text.slice(space + 1), line },
      );
      return;
    }
    case "error": {
      const message = spell(trimBlanks(rest));
      report(state, "error", message.length > 0 ? `#error ${message}` : "#error", line, column);
      return;
    }
    default:
      report(state, "error", `unknown directive '#${nameToken.text}'`, line, column);
  }
}

type DirectiveAt = { line: number; column: number; endColumn: number };

/** The single macro name after `#ifdef`/`#ifndef`/`#undef`; warns on anything after it. */
function expectMacroName(
  state: State,
  directive: string,
  rest: readonly PpToken[],
  at: DirectiveAt,
): string | undefined {
  const k = nextSignificant(rest, 0);
  const token = rest[k];
  if (token === undefined || token.type !== "ident") {
    report(state, "error", `#${directive} needs a macro name`, at.line, token?.column ?? at.column);
    return undefined;
  }
  warnExtraTokens(state, directive, rest.slice(k + 1), at);
  return token.text;
}

function warnExtraTokens(state: State, directive: string, rest: readonly PpToken[], at: DirectiveAt): void {
  const extra = rest[nextSignificant(rest, 0)];
  if (extra !== undefined) {
    report(state, "warning", `extra tokens after #${directive}`, at.line, extra.column);
  }
}

function handleConditional(state: State, name: string, rest: readonly PpToken[], at: DirectiveAt): void {
  const stack = state.conditionals;
  const top = stack[stack.length - 1];
  if (name === "if" || name === "ifdef" || name === "ifndef") {
    const parentActive = isActive(stack);
    const value = parentActive ? evaluateDirectiveCondition(state, name, rest, at) : false;
    stack.push({ line: at.line, column: at.column, parentActive, taken: value || !parentActive, active: value, sawElse: false });
    return;
  }
  if (top === undefined) {
    report(state, "error", `#${name} without #if`, at.line, at.column);
    return;
  }
  if (name === "endif") {
    if (top.parentActive) warnExtraTokens(state, name, rest, at);
    stack.pop();
    return;
  }
  if (top.sawElse) {
    report(state, "error", `#${name} after #else`, at.line, at.column);
    top.active = false;
    return;
  }
  if (name === "elif") {
    // An extension: the vcc docs list only #if/#ifdef/#ifndef/#else/#endif.
    if (!top.parentActive || top.taken) {
      top.active = false;
      return;
    }
    top.active = evaluateDirectiveCondition(state, "if", rest, at);
    top.taken = top.active;
    return;
  }
  // #else
  if (top.parentActive) warnExtraTokens(state, name, rest, at);
  top.sawElse = true;
  top.active = top.parentActive && !top.taken;
  top.taken = true;
}

function evaluateDirectiveCondition(state: State, name: string, rest: readonly PpToken[], at: DirectiveAt): boolean {
  if (name === "ifdef" || name === "ifndef") {
    const macroName = expectMacroName(state, name, rest, at);
    if (macroName === undefined) return false;
    return state.macros.has(macroName) === (name === "ifdef");
  }
  const replaced = replaceDefined(state, rest, at);
  if (replaced === undefined) return false;
  const expanded = expandMacros(replaced, state.macros, state.problems);
  const result = evaluateCondition(expanded, at.endColumn);
  if (result.type === "error") {
    report(state, "error", result.message, at.line, result.column);
    return false;
  }
  return result.value !== 0n;
}

/** Replaces `defined X` and `defined(X)` with 1 or 0, before macro expansion. */
function replaceDefined(state: State, tokens: readonly PpToken[], at: DirectiveAt): PpToken[] | undefined {
  const result: PpToken[] = [];
  let k = 0;
  while (k < tokens.length) {
    const token = tokens[k]!;
    if (token.type !== "ident" || token.text !== "defined") {
      result.push(token);
      k += 1;
      continue;
    }
    let j = nextSignificant(tokens, k + 1);
    const parenthesized = isPunct(tokens[j], "(");
    if (parenthesized) j = nextSignificant(tokens, j + 1);
    const operand = tokens[j];
    if (operand === undefined || operand.type !== "ident") {
      report(state, "error", "'defined' needs a macro name", at.line, operand?.column ?? token.column);
      return undefined;
    }
    if (parenthesized) {
      const close = nextSignificant(tokens, j + 1);
      if (!isPunct(tokens[close], ")")) {
        report(state, "error", "missing ')' after 'defined'", at.line, tokens[close]?.column ?? operand.column);
        return undefined;
      }
      j = close;
    }
    result.push({ ...token, type: "number", text: state.macros.has(operand.text) ? "1" : "0" });
    k = j + 1;
  }
  return result;
}

function handleDefine(state: State, rest: readonly PpToken[], at: DirectiveAt): void {
  const parsed = parseDefine(rest, at.column);
  if (parsed.type === "error") {
    report(state, "error", parsed.message, at.line, parsed.column);
    return;
  }
  const macro = parsed.macro;
  const previous = state.macros.get(macro.name);
  if (previous !== undefined && !sameDefinition(previous, macro)) {
    report(state, "warning", `macro '${macro.name}' redefined`, at.line, at.column);
  }
  state.macros.set(macro.name, macro);
}

function handleInclude(state: State, rest: readonly PpToken[], at: DirectiveAt): void {
  const target = spell(trimBlanks(rest));
  if (target === "<math.h>" || target === '"math.h"') return; // math macros are always defined
  const shown = target.length > 0 ? `: ${target}` : "";
  report(state, "error", `includes are not supported${shown}`, at.line, at.column);
}

