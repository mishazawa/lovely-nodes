// The parser's entry point: snippet text → `Program` and problems (lexer's first).
// Syntax errors never throw; each failed statement is reported and skipped.
import type { Program, Statement } from "./ast.js";
import { lex, type LexOptions } from "./lex.js";
import type { SnippetProblem } from "./problems.js";
import { advance, atEnd, atPunct, createCursor, peek, report } from "./parse-cursor.js";
import { parseStatementRecovering } from "./parse-statement.js";

export type ParseOptions = LexOptions;

export type ParseResult = { program: Program; problems: SnippetProblem[] };

export function parse(source: string, options: ParseOptions = {}): ParseResult {
  const { tokens, problems } = lex(source, options);
  const c = createCursor(tokens, problems);
  const start = peek(c).range;
  const body: Statement[] = [];
  while (!atEnd(c)) {
    if (atPunct(c, "}")) {
      report(c, "unexpected '}'", advance(c).range);
      continue;
    }
    const statement = parseStatementRecovering(c);
    if (statement !== null) body.push(statement);
  }
  const end = peek(c).range;
  return { program: { type: "Program", body, range: { start: start.start, end: end.end } }, problems };
}
