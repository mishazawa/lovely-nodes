// Statements, declarations and blocks, with statement-level error recovery:
// a failed statement skips to the next `;` (consumed) or `}` (left for the block).
import type {
  AttributeDeclaration,
  AttributeDeclarator,
  Block,
  Declaration,
  Declarator,
  Expression,
  For,
  Foreach,
  ForeachVariable,
  Statement,
  TypeSpec,
} from "./ast.js";
import type { SourceRange } from "./problems.js";
import { UNSUPPORTED_KEYWORDS, isTypeKeyword } from "./tokens.js";
import {
  advance,
  atEnd,
  atKeyword,
  atPunct,
  atTypeStart,
  describe,
  eatPunct,
  expectIdentifier,
  expectPunct,
  fail,
  isParseFailure,
  nested,
  parseTypeSpec,
  peek,
  rangeFrom,
  report,
  typeLengthAt,
  type Cursor,
} from "./parse-cursor.js";
import { parseExpression } from "./parse-expression.js";
import { parseFunctionAfterName, parseFunctionWithKeyword, parseStruct } from "./parse-definition.js";

export function parseStatement(c: Cursor): Statement {
  return nested(c, () => parseStatementHere(c));
}

function parseStatementHere(c: Cursor): Statement {
  const token = peek(c);
  if (token.type === "punct" && token.value === "{") return parseBlock(c);
  if (token.type === "punct" && token.value === ";") {
    advance(c);
    return { type: "EmptyStatement", range: token.range };
  }
  if (token.type === "keyword") {
    switch (token.value) {
      case "if":
        return parseIf(c);
      case "for":
        return parseFor(c);
      case "foreach":
        return parseForeach(c);
      case "while":
        return parseWhile(c);
      case "do":
        return parseDoWhile(c);
      case "break":
      case "continue":
        advance(c);
        expectPunct(c, ";", `after '${token.value}'`);
        return { type: token.value === "break" ? "Break" : "Continue", range: rangeFrom(c, token.range) };
      case "return":
        return parseReturn(c);
      case "struct":
        return parseStruct(c);
      case "function":
        return parseFunctionWithKeyword(c);
      case "const":
        return parseTypedStatement(c);
      default:
        if ((UNSUPPORTED_KEYWORDS as readonly string[]).includes(token.value)) {
          fail(c, `'${token.value}' is not supported in snippets`);
        }
    }
    if (isTypeKeyword(token.value) && !atPunct(c, "(", 1)) return parseTypedStatement(c);
  }
  if (token.type === "identifier" && atTypeStart(c)) return parseTypedStatement(c);
  const expression = parseExpression(c);
  expectPunct(c, ";", "after the expression");
  return { type: "ExpressionStatement", expression, range: rangeFrom(c, expression.range) };
}

/** `{ statements }`; recovers inside, so one bad statement does not lose the block. */
export function parseBlock(c: Cursor): Block {
  const open = expectPunct(c, "{", "to start a block");
  const body = parseStatementsUntilBrace(c);
  if (!atPunct(c, "}")) report(c, "expected '}' to close the block", peek(c).range);
  else advance(c);
  return { type: "Block", body, range: rangeFrom(c, open.range) };
}

function parseStatementsUntilBrace(c: Cursor): Statement[] {
  const body: Statement[] = [];
  while (!atEnd(c) && !atPunct(c, "}")) {
    const statement = parseStatementRecovering(c);
    if (statement !== null) body.push(statement);
  }
  return body;
}

/** Parses one statement; on a syntax error resynchronizes and returns null. */
export function parseStatementRecovering(c: Cursor): Statement | null {
  try {
    return parseStatement(c);
  } catch (error) {
    if (!isParseFailure(error)) throw error;
    synchronize(c);
    return null;
  }
}

/** Skips past the next `;` or a balanced `{…}`, or up to an unmatched `}`. */
export function synchronize(c: Cursor): void {
  let depth = 0;
  while (!atEnd(c)) {
    const token = peek(c);
    if (token.type === "punct" && token.value === ";" && depth === 0) {
      advance(c);
      return;
    }
    if (token.type === "punct" && token.value === "{") depth++;
    if (token.type === "punct" && token.value === "}") {
      if (depth === 0) return;
      depth--;
      advance(c);
      if (depth === 0) return;
      continue;
    }
    advance(c);
  }
}

// ── Declarations ────────────────────────────────────────────────────────────

/**
 * A statement that starts with `[const] type`: a variable declaration, an attribute
 * declaration (`float @mass = 1;`) or a function definition (`float f(…) {…}`).
 */
function parseTypedStatement(c: Cursor): Statement {
  const start = peek(c).range;
  const isConst = atKeyword(c, "const");
  if (isConst) advance(c);
  const baseType = parseTypeSpec(c);
  const next = peek(c);
  if (next.type === "binding") {
    if (isConst) report(c, "an attribute declaration cannot be 'const'", start);
    return parseAttributeDeclaration(c, baseType, start);
  }
  if (next.type === "identifier" && atPunct(c, "(", 1)) {
    if (isConst) report(c, "a function cannot be 'const'", start);
    return parseFunctionAfterName(c, baseType, start);
  }
  const declaration = parseDeclarationAfterType(c, baseType, isConst, start);
  expectPunct(c, ";", "after the declaration");
  return { ...declaration, range: rangeFrom(c, start) };
}

/** Declarators after the base type, up to (not including) the `;`. */
export function parseDeclarationAfterType(
  c: Cursor,
  baseType: TypeSpec,
  isConst: boolean,
  start: SourceRange,
): Declaration {
  const declarators: Declarator[] = [];
  do declarators.push(parseDeclarator(c));
  while (eatPunct(c, ","));
  return { type: "Declaration", isConst, baseType, declarators, range: rangeFrom(c, start) };
}

function parseDeclarator(c: Cursor): Declarator {
  const name = expectIdentifier(c, "a variable name");
  let isArray = false;
  let arraySize: Expression | null = null;
  if (eatPunct(c, "[")) {
    isArray = true;
    if (!atPunct(c, "]")) arraySize = parseExpression(c);
    expectPunct(c, "]", "after the array size");
  }
  const init = eatPunct(c, "=") ? parseExpression(c) : null;
  return {
    type: "Declarator",
    name: name.value,
    nameRange: name.range,
    isArray,
    arraySize,
    init,
    range: rangeFrom(c, name.range),
  };
}

function parseAttributeDeclaration(c: Cursor, valueType: TypeSpec, start: SourceRange): AttributeDeclaration {
  const declarators: AttributeDeclarator[] = [];
  do {
    const token = peek(c);
    if (token.type !== "binding") fail(c, `expected an attribute like '@name', found ${describe(token)}`);
    advance(c);
    const init = eatPunct(c, "=") ? parseExpression(c) : null;
    declarators.push({
      type: "AttributeDeclarator",
      binding: { type: "Binding", prefix: token.prefix, isArray: token.isArray, name: token.name, range: token.range },
      init,
      range: rangeFrom(c, token.range),
    });
  } while (eatPunct(c, ","));
  expectPunct(c, ";", "after the attribute declaration");
  return { type: "AttributeDeclaration", valueType, declarators, range: rangeFrom(c, start) };
}

// ── Control flow ────────────────────────────────────────────────────────────

function parseCondition(c: Cursor, keyword: string): Expression {
  expectPunct(c, "(", `after '${keyword}'`);
  const test = parseExpression(c);
  expectPunct(c, ")", `after the '${keyword}' condition`);
  return test;
}

function parseIf(c: Cursor): Statement {
  const start = advance(c).range;
  const test = parseCondition(c, "if");
  const consequent = parseStatement(c);
  let alternate: Statement | null = null;
  if (atKeyword(c, "else")) {
    advance(c);
    alternate = parseStatement(c);
  }
  return { type: "If", test, consequent, alternate, range: rangeFrom(c, start) };
}

function parseWhile(c: Cursor): Statement {
  const start = advance(c).range;
  const test = parseCondition(c, "while");
  const body = parseStatement(c);
  return { type: "While", test, body, range: rangeFrom(c, start) };
}

/** `do statement while (condition);`: the `while` is required (ADR 0002). */
function parseDoWhile(c: Cursor): Statement {
  const start = advance(c).range;
  const body = parseStatement(c);
  if (!atKeyword(c, "while")) fail(c, `expected 'while' after the 'do' body, found ${describe(peek(c))}`);
  advance(c);
  const test = parseCondition(c, "while");
  expectPunct(c, ";", "after 'do … while (…)'");
  return { type: "DoWhile", body, test, range: rangeFrom(c, start) };
}

function parseReturn(c: Cursor): Statement {
  const start = advance(c).range;
  const value = atPunct(c, ";") ? null : parseExpression(c);
  expectPunct(c, ";", "after 'return'");
  return { type: "Return", value, range: rangeFrom(c, start) };
}

function parseFor(c: Cursor): For {
  const start = advance(c).range;
  expectPunct(c, "(", "after 'for'");
  let init: For["init"] = null;
  if (!atPunct(c, ";")) {
    if (atKeyword(c, "const") || (atTypeStart(c) && !atPunct(c, "(", 1))) {
      const declStart = peek(c).range;
      const isConst = atKeyword(c, "const");
      if (isConst) advance(c);
      init = parseDeclarationAfterType(c, parseTypeSpec(c), isConst, declStart);
    } else {
      init = parseExpression(c);
    }
  }
  expectPunct(c, ";", "after the 'for' initializer");
  const test = atPunct(c, ";") ? null : parseExpression(c);
  expectPunct(c, ";", "after the 'for' condition");
  const update = atPunct(c, ")") ? null : parseExpression(c);
  expectPunct(c, ")", "after the 'for' step");
  const body = parseStatement(c);
  return { type: "For", init, test, update, body, range: rangeFrom(c, start) };
}

/**
 * `foreach (value; array)`, `foreach (index, value; array)`, and the typed forms
 * `foreach (vector v; array)`, `foreach (int i; vector v; array)`.
 */
function parseForeach(c: Cursor): Foreach {
  const start = advance(c).range;
  expectPunct(c, "(", "after 'foreach'");
  const first = parseForeachVariable(c);
  let second: ForeachVariable | null = null;
  if (eatPunct(c, ",")) {
    second = parseForeachVariable(c);
    expectPunct(c, ";", "before the array in 'foreach'");
  } else {
    expectPunct(c, ";", "after the 'foreach' variable");
    if (foreachVariableAhead(c)) {
      second = parseForeachVariable(c);
      expectPunct(c, ";", "before the array in 'foreach'");
    }
  }
  const iterable = parseExpression(c);
  expectPunct(c, ")", "after the 'foreach' array");
  const body = parseStatement(c);
  const index = second === null ? null : first;
  const value = second ?? first;
  return { type: "Foreach", index, value, iterable, body, range: rangeFrom(c, start) };
}

/** `[type] name` followed by `;`: a second foreach variable rather than the array. */
function foreachVariableAhead(c: Cursor): boolean {
  const typeLength = typeLengthAt(c);
  if (typeLength > 0 && peek(c, typeLength).type === "identifier" && atPunct(c, ";", typeLength + 1)) return true;
  return peek(c).type === "identifier" && atPunct(c, ";", 1);
}

function parseForeachVariable(c: Cursor): ForeachVariable {
  const start = peek(c).range;
  const typed = atTypeStart(c);
  const valueType = typed ? parseTypeSpec(c) : null;
  const name = expectIdentifier(c, "a variable name in 'foreach'");
  return { type: "ForeachVariable", name: name.value, valueType, range: rangeFrom(c, start) };
}
