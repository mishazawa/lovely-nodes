// Expressions: recursive descent over the precedence table of SideFX `vex/lang`
// (high → low): postfix/call/index/member; unary and C casts; * / %; + -;
// < > <= >=; == != ~=; &; ^; |; &&; ||; ?: (right); assignments (right).
import type {
  AssignmentOperator,
  BinaryOperator,
  Expression,
  TypeSpec,
  UnaryOperator,
} from "./ast.js";
import { spanRanges } from "./problems.js";
import { isTypeKeyword } from "./tokens.js";
import {
  advance,
  atPunct,
  deepen,
  describe,
  eatPunct,
  expectIdentifier,
  expectPunct,
  fail,
  isPunct,
  nested,
  parseTypeSpec,
  peek,
  rangeFrom,
  type Cursor,
} from "./parse-cursor.js";

const ASSIGNMENT_OPERATORS: readonly string[] = ["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="];

/** Binding power of binary operators; higher binds tighter. */
const BINARY_PRECEDENCE: Readonly<Record<string, number>> = {
  "||": 1,
  "&&": 2,
  "|": 3,
  "^": 4,
  "&": 5,
  "==": 6, "!=": 6, "~=": 6,
  "<": 7, ">": 7, "<=": 7, ">=": 7,
  "+": 8, "-": 8,
  "*": 9, "/": 9, "%": 9,
};

const UNARY_OPERATORS: readonly string[] = ["-", "+", "!", "~"];

export function parseExpression(c: Cursor): Expression {
  return parseAssignment(c);
}

function parseAssignment(c: Cursor): Expression {
  const target = parseConditional(c);
  const token = peek(c);
  if (token.type !== "punct" || !ASSIGNMENT_OPERATORS.includes(token.value)) return target;
  advance(c);
  const value = nested(c, () => parseAssignment(c));
  return {
    type: "Assignment",
    operator: token.value as AssignmentOperator,
    target,
    value,
    range: spanRanges(target.range, value.range),
  };
}

function parseConditional(c: Cursor): Expression {
  const test = parseBinary(c, 1);
  if (!eatPunct(c, "?")) return test;
  const consequent = nested(c, () => parseAssignment(c));
  expectPunct(c, ":", "in a conditional expression");
  const alternate = nested(c, () => parseConditional(c));
  return { type: "Conditional", test, consequent, alternate, range: spanRanges(test.range, alternate.range) };
}

function parseBinary(c: Cursor, minPrecedence: number): Expression {
  let left = parseUnary(c);
  for (let length = 1; ; length++) {
    const token = peek(c);
    const precedence = token.type === "punct" ? BINARY_PRECEDENCE[token.value] : undefined;
    if (precedence === undefined || precedence < minPrecedence || token.type !== "punct") return left;
    deepen(c, length);
    advance(c);
    const right = parseBinary(c, precedence + 1);
    const range = spanRanges(left.range, right.range);
    if (token.value === "&&" || token.value === "||") {
      left = { type: "Logical", operator: token.value, left, right, range };
    } else {
      left = { type: "Binary", operator: token.value as BinaryOperator, left, right, range };
    }
  }
}

function parseUnary(c: Cursor): Expression {
  return nested(c, () => parseUnaryHere(c));
}

function parseUnaryHere(c: Cursor): Expression {
  const token = peek(c);
  if (token.type === "punct" && UNARY_OPERATORS.includes(token.value)) {
    advance(c);
    const operand = parseUnary(c);
    return { type: "Unary", operator: token.value as UnaryOperator, operand, range: spanRanges(token.range, operand.range) };
  }
  if (token.type === "punct" && (token.value === "++" || token.value === "--")) {
    advance(c);
    const operand = parseUnary(c);
    return { type: "Update", operator: token.value, prefix: true, operand, range: spanRanges(token.range, operand.range) };
  }
  if (castAhead(c)) {
    advance(c);
    const target: TypeSpec = parseTypeSpec(c);
    expectPunct(c, ")", "after the cast type");
    const operand = parseUnary(c);
    return { type: "Cast", target, operand, range: spanRanges(token.range, operand.range) };
  }
  return parsePostfix(c);
}

/** `(type)` or `(type[])` with a type keyword: a C-style cast. Struct-name casts are not supported. */
function castAhead(c: Cursor): boolean {
  if (!atPunct(c, "(")) return false;
  const name = peek(c, 1);
  if (name.type !== "keyword" || !isTypeKeyword(name.value)) return false;
  if (atPunct(c, ")", 2)) return true;
  return atPunct(c, "[", 2) && atPunct(c, "]", 3) && atPunct(c, ")", 4);
}

function parsePostfix(c: Cursor): Expression {
  let expression = parsePrimary(c);
  for (let length = 1; ; length++) {
    const token = peek(c);
    const postfix = token.type === "punct" && ["[", ".", "->", "++", "--"].includes(token.value);
    if (!postfix) return expression;
    deepen(c, length);
    if (isPunct(token, "[")) {
      expression = parseIndexOrSlice(c, expression);
    } else if (isPunct(token, ".")) {
      advance(c);
      const name = expectIdentifier(c, "a component or field name after '.'");
      expression = {
        type: "Member",
        object: expression,
        name: name.value,
        nameRange: name.range,
        range: spanRanges(expression.range, name.range),
      };
    } else if (isPunct(token, "->")) {
      advance(c);
      const method = expectIdentifier(c, "a function name after '->'");
      expectPunct(c, "(", `after '${method.value}'`);
      const args = parseArguments(c);
      expression = {
        type: "MethodCall",
        object: expression,
        method: method.value,
        methodRange: method.range,
        args,
        range: rangeFrom(c, expression.range),
      };
    } else if (token.type === "punct" && (token.value === "++" || token.value === "--")) {
      advance(c);
      expression = {
        type: "Update",
        operator: token.value,
        prefix: false,
        operand: expression,
        range: spanRanges(expression.range, token.range),
      };
    } else {
      return expression;
    }
  }
}

/** `[i]` or a slice `[start:end:step]` with every part optional. */
function parseIndexOrSlice(c: Cursor, object: Expression): Expression {
  advance(c); // [
  const start = atPunct(c, ":") ? null : parseExpression(c);
  if (start !== null && eatPunct(c, "]")) {
    return { type: "Index", object, index: start, range: rangeFrom(c, object.range) };
  }
  expectPunct(c, ":", "or ']' in an index");
  const end = atPunct(c, ":") || atPunct(c, "]") ? null : parseExpression(c);
  let step: Expression | null = null;
  if (eatPunct(c, ":") && !atPunct(c, "]")) step = parseExpression(c);
  expectPunct(c, "]", "to close the slice");
  return { type: "Slice", object, start, end, step, range: rangeFrom(c, object.range) };
}

/** Arguments after the opening `(`, through the closing `)`. */
function parseArguments(c: Cursor): Expression[] {
  const args: Expression[] = [];
  if (eatPunct(c, ")")) return args;
  for (;;) {
    args.push(parseExpression(c));
    if (eatPunct(c, ")")) return args;
    expectPunct(c, ",", "or ')' in the argument list");
  }
}

function parsePrimary(c: Cursor): Expression {
  const token = peek(c);
  switch (token.type) {
    case "int":
      advance(c);
      return { type: "IntLiteral", value: token.value, text: token.text, range: token.range };
    case "float":
      advance(c);
      return { type: "FloatLiteral", value: token.value, text: token.text, range: token.range };
    case "string":
      advance(c);
      return { type: "StringLiteral", value: token.value, range: token.range };
    case "binding":
      advance(c);
      return { type: "Binding", prefix: token.prefix, isArray: token.isArray, name: token.name, range: token.range };
    case "identifier":
      advance(c);
      if (atPunct(c, "(")) return parseCall(c, token.value, token.range);
      return { type: "Identifier", name: token.value, range: token.range };
    case "keyword":
      if (token.value === "true" || token.value === "false") {
        advance(c);
        return { type: "IntLiteral", value: token.value === "true" ? 1 : 0, text: token.text, range: token.range };
      }
      if (isTypeKeyword(token.value) && atPunct(c, "(", 1)) {
        advance(c);
        return parseCall(c, token.value, token.range);
      }
      return fail(c, `expected an expression, found ${describe(token)}`);
    case "punct":
      if (token.value === "(") {
        advance(c);
        const inner = parseExpression(c);
        expectPunct(c, ")", "to close the parenthesis");
        return { ...inner, range: rangeFrom(c, token.range) };
      }
      if (token.value === "{") return parseBraceList(c);
      return fail(c, `expected an expression, found ${describe(token)}`);
    case "eof":
      return fail(c, "expected an expression, found end of snippet");
  }
}

function parseCall(c: Cursor, callee: string, calleeRange: Expression["range"]): Expression {
  advance(c); // (
  const args = parseArguments(c);
  return { type: "Call", callee, calleeRange, args, range: rangeFrom(c, calleeRange) };
}

/** `{a, b, …}`, nested freely; a trailing comma is allowed. */
export function parseBraceList(c: Cursor): Expression {
  const open = expectPunct(c, "{", "to start a list");
  const elements: Expression[] = [];
  while (!atPunct(c, "}")) {
    elements.push(parseExpression(c));
    if (!eatPunct(c, ",")) break;
  }
  expectPunct(c, "}", "or ',' in a brace list");
  return { type: "BraceList", elements, range: rangeFrom(c, open.range) };
}
