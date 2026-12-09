// Test helpers for the parser: compact S-expression printing of the AST.
// Used by the parse*.test.ts files only.
import type { Expression, Statement, TypeSpec } from "./ast.js";
import { parse } from "./parse.js";

export function typeText(spec: TypeSpec): string {
  return spec.isArray ? `${spec.name}[]` : spec.name;
}

/** An expression as a compact S-expression, e.g. `(+ a (* b c))`. */
export function sexpr(e: Expression): string {
  switch (e.type) {
    case "IntLiteral":
    case "FloatLiteral":
      return e.text;
    case "StringLiteral":
      return JSON.stringify(e.value);
    case "Identifier":
      return e.name;
    case "Binding":
      return `${e.prefix ?? ""}${e.isArray ? "[]" : ""}@${e.name}`;
    case "Unary":
      return `(${e.operator} ${sexpr(e.operand)})`;
    case "Update":
      return e.prefix ? `(pre${e.operator} ${sexpr(e.operand)})` : `(post${e.operator} ${sexpr(e.operand)})`;
    case "Binary":
    case "Logical":
      return `(${e.operator} ${sexpr(e.left)} ${sexpr(e.right)})`;
    case "Assignment":
      return `(${e.operator} ${sexpr(e.target)} ${sexpr(e.value)})`;
    case "Conditional":
      return `(? ${sexpr(e.test)} ${sexpr(e.consequent)} ${sexpr(e.alternate)})`;
    case "Call":
      return `(call ${e.callee}${e.args.map((a) => " " + sexpr(a)).join("")})`;
    case "Cast":
      return `(cast ${typeText(e.target)} ${sexpr(e.operand)})`;
    case "Index":
      return `(index ${sexpr(e.object)} ${sexpr(e.index)})`;
    case "Slice": {
      const part = (p: Expression | null): string => (p === null ? "_" : sexpr(p));
      return `(slice ${sexpr(e.object)} ${part(e.start)} ${part(e.end)} ${part(e.step)})`;
    }
    case "Member":
      return `(. ${sexpr(e.object)} ${e.name})`;
    case "MethodCall":
      return `(-> ${sexpr(e.object)} ${e.method}${e.args.map((a) => " " + sexpr(a)).join("")})`;
    case "BraceList":
      return `{${e.elements.map(sexpr).join(" ")}}`;
  }
}

/** Parses `source` as one expression statement, expecting no problems. */
export function expr(source: string): string {
  const { program, problems } = parse(source + ";");
  if (problems.length > 0) throw new Error(problems.map((p) => p.message).join("; "));
  const statement = program.body[0];
  if (program.body.length !== 1 || statement?.type !== "ExpressionStatement") {
    throw new Error(`not one expression statement: ${source}`);
  }
  return sexpr(statement.expression);
}

/** Parses `source`, expecting no problems, and returns its statements. */
export function statements(source: string): Statement[] {
  const { program, problems } = parse(source);
  if (problems.length > 0) throw new Error(problems.map((p) => p.message).join("; "));
  return program.body;
}

/** Parses `source`, expecting exactly one statement and no problems. */
export function statement(source: string): Statement {
  const body = statements(source);
  if (body.length !== 1 || body[0] === undefined) throw new Error(`expected one statement, got ${body.length}`);
  return body[0];
}
