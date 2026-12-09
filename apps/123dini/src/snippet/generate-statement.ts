// Typed statements → JS source lines. Control flow maps one to one onto JS
// (`foreach` becomes a counted `for`); a
// snippet's `return;` becomes `break body;`, leaving the labelled block that holds
// the element's code so the stores after it still run. Every loop iteration
// first takes one from the run's loop budget (`loopBudget`, see generate.ts);
// when it runs out, `h.loopLimit()` throws and the run stops with a problem.
import { generateExpression, newTemp, type GenerateState } from "./generate-expression.js";
import type { TForeach, TForeachVariable, TStatement } from "./typed.js";

/** The label of the block around one element's code. */
export const BODY_LABEL = "body";

/** The run-wide count of loop iterations left. */
export const LOOP_BUDGET = "loopBudget";

function loopGuard(indent: string): string {
  return `${indent}if (--${LOOP_BUDGET} < 0) h.loopLimit();`;
}

export function generateStatements(g: GenerateState, statements: readonly TStatement[], indent: string): string[] {
  return statements.flatMap((statement) => generateStatement(g, statement, indent));
}

function generateStatement(g: GenerateState, s: TStatement, indent: string): string[] {
  const inner = indent + "  ";
  switch (s.type) {
    case "expression":
      return [`${indent}${generateExpression(g, s.expression)};`];
    case "declare":
      return [`${indent}${declaration(g, s)};`];
    case "block":
      return [`${indent}{`, ...generateStatements(g, s.body, inner), `${indent}}`];
    case "if": {
      const lines = [`${indent}if (${generateExpression(g, s.test)}) {`, ...nested(g, s.consequent, inner)];
      if (s.alternate === null) return [...lines, `${indent}}`];
      return [...lines, `${indent}} else {`, ...nested(g, s.alternate, inner), `${indent}}`];
    }
    case "for": {
      const init = s.init === null ? "" : forInit(g, s.init);
      const test = s.test === null ? "" : generateExpression(g, s.test);
      const update = s.update === null ? "" : generateExpression(g, s.update);
      return [`${indent}for (${init}; ${test}; ${update}) {`, loopGuard(inner), ...nested(g, s.body, inner), `${indent}}`];
    }
    case "while":
      return [`${indent}while (${generateExpression(g, s.test)}) {`, loopGuard(inner), ...nested(g, s.body, inner), `${indent}}`];
    case "doWhile":
      return [`${indent}do {`, loopGuard(inner), ...nested(g, s.body, inner), `${indent}} while (${generateExpression(g, s.test)});`];
    case "foreach":
      return foreach(g, s, indent);
    case "break":
      return [`${indent}break;`];
    case "continue":
      return [`${indent}continue;`];
    case "exit":
      return [`${indent}break ${BODY_LABEL};`];
    case "return":
      return functionReturn(g, s.value === null ? null : generateExpression(g, s.value), indent);
    case "empty":
      return [];
  }
}

/** A statement inside braces the caller writes: a block's statements are inlined (the braces already scope them). */
function nested(g: GenerateState, s: TStatement, indent: string): string[] {
  return s.type === "block" ? generateStatements(g, s.body, indent) : generateStatement(g, s, indent);
}

/** `return` from a user function: the written parameters are stored for the caller first. */
export function functionReturn(g: GenerateState, value: string | null, indent: string): string[] {
  if (g.outs.length === 0) return [`${indent}return${value === null ? "" : ` ${value}`};`];
  if (value === null) return [`${indent}{ ${g.outs.join("; ")}; return; }`];
  const result = newTemp(g);
  return [`${indent}return (${result} = ${value}, ${g.outs.join(", ")}, ${result});`];
}

function declaration(g: GenerateState, s: Extract<TStatement, { type: "declare" }>): string {
  const parts = s.declarators.map((d) => `${d.name} = ${generateExpression(g, d.init)}`);
  return `${s.isConst ? "const" : "let"} ${parts.join(", ")}`;
}

function forInit(g: GenerateState, init: TStatement): string {
  if (init.type === "declare") return declaration(g, init);
  if (init.type === "expression") return generateExpression(g, init.expression);
  throw new Error("generate: a for initializer is a declaration or an expression");
}

/**
 * `foreach`: the iterable into a temporary (a string as its UTF-8 bytes), then a
 * counted loop over it; the variables are set at the top of each iteration.
 */
function foreach(g: GenerateState, s: TForeach, indent: string): string[] {
  const inner = indent + "  ";
  const items = newTemp(g);
  const i = newTemp(g);
  const n = newTemp(g);
  const iterable = generateExpression(g, s.iterable);
  const item = s.over === "string" ? `h.charAtByte(${items}, ${i})` : `${items}[${i}]`;
  const variable = (v: TForeachVariable, current: string): string =>
    `${inner}${v.declare ? "let " : ""}${v.name} = ${generateExpression(g, v.value, current)};`;
  return [
    `${indent}${items} = ${s.over === "string" ? `h.utf8(${iterable})` : iterable};`,
    `${indent}for (${i} = 0, ${n} = ${items}.length; ${i} < ${n}; ${i}++) {`,
    loopGuard(inner),
    ...(s.index === null ? [] : [variable(s.index, i)]),
    variable(s.value, item),
    ...nested(g, s.body, inner),
    `${indent}}`,
  ];
}
