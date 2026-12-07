// Definitions: user functions (`[function] type name(params) {…}`) and structs
// (`struct name { members; functions }`).
import type { Declaration, FunctionDefinition, Parameter, StructDefinition, TypeSpec } from "./ast.js";
import type { SourceRange } from "./problems.js";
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
  parseTypeSpec,
  peek,
  rangeFrom,
  report,
  type Cursor,
} from "./parse-cursor.js";
import { parseBlock, parseDeclarationAfterType, synchronize } from "./parse-statement.js";

/** `function [type] name(params) {…}`, at the `function` keyword. */
export function parseFunctionWithKeyword(c: Cursor): FunctionDefinition {
  const start = advance(c).range; // function
  const returnType = parseTypeSpec(c);
  if (peek(c).type !== "identifier") fail(c, `expected a function name, found ${describe(peek(c))}`);
  return parseFunctionAfterName(c, returnType, start);
}

/** After the return type: `name(params) {…}`. */
export function parseFunctionAfterName(c: Cursor, returnType: TypeSpec, start: SourceRange): FunctionDefinition {
  const name = expectIdentifier(c, "a function name");
  expectPunct(c, "(", `after the function name '${name.value}'`);
  const params = parseParameters(c);
  if (!atPunct(c, "{")) fail(c, `expected '{' to start the body of '${name.value}', found ${describe(peek(c))}`);
  const body = parseBlock(c);
  return {
    type: "FunctionDefinition",
    returnType,
    name: name.value,
    nameRange: name.range,
    params,
    body,
    range: rangeFrom(c, start),
  };
}

/**
 * Parameters after `(`, through `)`. Groups are separated by `;`; inside a group,
 * names after a `,` share the group's type and qualifiers (`int a, b; string c`).
 * A `,` followed by a new type starts a new group, as in C (`float a, float b`).
 */
function parseParameters(c: Cursor): Parameter[] {
  const params: Parameter[] = [];
  if (eatPunct(c, ")")) return params;
  for (;;) {
    parseParameterGroup(c, params);
    if (eatPunct(c, ")")) return params;
    expectPunct(c, ";", "or ')' between parameters");
  }
}

function parseParameterGroup(c: Cursor, params: Parameter[]): void {
  const start = peek(c).range;
  let isConst = false;
  let isExport = false;
  while (atKeyword(c, "const") || atKeyword(c, "export")) {
    if (atKeyword(c, "const")) isConst = true;
    else isExport = true;
    advance(c);
  }
  const groupType = parseTypeSpec(c);
  let paramStart = start;
  for (;;) {
    const name = expectIdentifier(c, "a parameter name");
    let isArray = groupType.isArray;
    if (atPunct(c, "[")) {
      advance(c);
      expectPunct(c, "]", "after '[' in a parameter");
      isArray = true;
    }
    params.push({
      type: "Parameter",
      name: name.value,
      nameRange: name.range,
      valueType: { ...groupType, isArray },
      isConst,
      isExport,
      range: rangeFrom(c, paramStart),
    });
    if (!atPunct(c, ",")) return;
    if (newGroupAfterComma(c)) {
      advance(c);
      parseParameterGroup(c, params);
      return;
    }
    advance(c);
    paramStart = peek(c).range;
  }
}

function newGroupAfterComma(c: Cursor): boolean {
  return atKeyword(c, "const", 1) || atKeyword(c, "export", 1) || atTypeStart(c, 1);
}

/** `struct name { type a = default, b; type c[]; rettype f(…) {…} } [;]` */
export function parseStruct(c: Cursor): StructDefinition {
  const start = advance(c).range; // struct
  const name = expectIdentifier(c, "a struct name");
  expectPunct(c, "{", `after 'struct ${name.value}'`);
  const members: Declaration[] = [];
  const methods: FunctionDefinition[] = [];
  while (!atEnd(c) && !atPunct(c, "}")) {
    try {
      parseStructItem(c, members, methods);
    } catch (error) {
      if (!isParseFailure(error)) throw error;
      synchronize(c);
    }
  }
  if (!atPunct(c, "}")) report(c, `expected '}' to close 'struct ${name.value}'`, peek(c).range);
  else advance(c);
  eatPunct(c, ";");
  return {
    type: "StructDefinition",
    name: name.value,
    nameRange: name.range,
    members,
    methods,
    range: rangeFrom(c, start),
  };
}

function parseStructItem(c: Cursor, members: Declaration[], methods: FunctionDefinition[]): void {
  if (eatPunct(c, ";")) return;
  if (atKeyword(c, "function")) {
    methods.push(parseFunctionWithKeyword(c));
    return;
  }
  const start = peek(c).range;
  const isConst = atKeyword(c, "const");
  if (isConst) advance(c);
  const baseType = parseTypeSpec(c);
  if (peek(c).type === "identifier" && atPunct(c, "(", 1)) {
    methods.push(parseFunctionAfterName(c, baseType, start));
    return;
  }
  const declaration = parseDeclarationAfterType(c, baseType, isConst, start);
  expectPunct(c, ";", "after the struct member");
  members.push({ ...declaration, range: rangeFrom(c, start) });
}
