// User functions (SideFX `vex/lang`, "Functions"): definitions, `return`, calls
// with by-reference parameters, overloads, the recursion check.
//
// - A function is visible after its definition, in the block that holds it and
//   the blocks inside (like a variable), also inside later functions' bodies. A
//   function body sees its parameters and its own locals only, not the locals
//   around it (in VEX snippet functions live outside the snippet's body), and no
//   attribute bindings (`// houdini-check`: pass them as arguments).
// - Overloads: a user function adds overloads to its name, core ones included
//   (`int len(mytype x)` extends `len`). One with exactly the parameters and
//   return type of a visible one hides it (the innermost wins); the same signature
//   twice in one scope is an error. Resolution is functions-resolve.ts's, by
//   arguments, then by the expected return type.
// - Parameters are by reference. The function's JS gets the argument values; for
//   each parameter the body writes (checkLValue marks it), the function stores the
//   final value for the caller, which writes it back to the argument when that is
//   a place (a variable, a binding, an element, a field, a component) of exactly
//   the parameter's type. Any other argument (an expression, a converted value)
//   is a temporary. Arrays, dicts and structs are passed as the caller's own
//   object, so in-place changes are seen at once; a written parameter given a
//   temporary gets a copy. Known difference from true references: an argument
//   place is evaluated again for the write-back (`f(a[i++])` steps twice) and
//   two scalar arguments naming one variable do not alias.
// - Recursion, direct or mutual (through a nested function), is an error: a call
//   that resolves to a function whose body is being checked.
import type { Expression, FunctionDefinition, Return } from "./ast.js";
import { convertForAssignment, convertTo, owned } from "./check-convert.js";
import { checkExpression } from "./check-expression.js";
import { checkLValue } from "./check-lvalue.js";
import {
  declareLocal,
  errorExpression,
  inScope,
  reportError,
  SILENT_ERROR,
  type CheckState,
  type FunctionContext,
  type LocalVariable,
  type StructInfo,
} from "./check-state.js";
import { resolveTypeSpec } from "./check-type-spec.js";
import type { Overload, UserFunction } from "./functions.js";
import type { SourceRange } from "./problems.js";
import type { TAssign, TExpr, TStatement } from "./typed.js";
import { ERROR, isError, typeEquals, typeName, type Type } from "./types.js";

/** Statements of a body, checked in its scope; passed in to avoid an import cycle with check-statement.ts. */
export type BodyChecker = (state: CheckState, body: FunctionDefinition["body"]["body"]) => TStatement[];

/** Every overload of `name` visible here: user ones from the innermost scope out, then the core table's. */
export function lookupFunctions(state: CheckState, name: string): Overload[] | undefined {
  const found: Overload[] = [];
  const seen = new Set<string>();
  const add = (overload: Overload): void => {
    const key = signatureKey(overload);
    if (seen.has(key)) return;
    seen.add(key);
    found.push(overload);
  };
  for (let i = state.functionScopes.length - 1; i >= 0; i--) state.functionScopes[i]?.get(name)?.forEach(add);
  state.functions.get(name)?.overloads.forEach(add);
  return found.length === 0 ? undefined : found;
}

function signatureKey(overload: Overload): string {
  return `${overload.params.map(typeName).join(",")}->${typeName(overload.returns)}`;
}

/**
 * Checks a function definition (or, with `thisStruct`, a method) and makes it
 * callable after this point. Gives the overload, or undefined after a problem
 * in its signature.
 */
export function checkFunctionDefinition(
  state: CheckState,
  def: FunctionDefinition,
  checkBody: BodyChecker,
  thisStruct: StructInfo | null = null,
): Overload | undefined {
  const returns = resolveTypeSpec(state, def.returnType, true);
  const paramTypes = def.params.map((param) => resolveTypeSpec(state, param.valueType));
  if (returns === undefined || paramTypes.some((t) => t === undefined)) {
    const context: FunctionContext = { name: def.name, returnType: ERROR, thisStruct, thisLocal: null };
    inFunctionBody(state, context, () => checkBody(state, def.body.body));
    return undefined;
  }
  const params = [...(thisStruct === null ? [] : [thisStruct.type]), ...(paramTypes as Type[])];
  const count = state.functionNames.get(def.name) ?? 0;
  state.functionNames.set(def.name, count + 1);
  // `$` never appears in a snippet name, so `f$name`, `f$Struct$method` and their `$n` overloads cannot meet.
  const prefix = thisStruct === null ? "f$" : `f$${thisStruct.type.type === "struct" ? thisStruct.type.name : ""}$`;
  const user: UserFunction = {
    name: def.name,
    jsName: `${prefix}${def.name}${count === 0 ? "" : `$${count}`}`,
    written: params.map(() => false),
    defining: true,
  };
  const overload: Overload = { params, returns, user, emit: (args) => `${user.jsName}(${args.join(", ")})` };
  const scope =
    thisStruct === null ? (state.functionScopes[state.functionScopes.length - 1] as Map<string, Overload[]>) : thisStruct.methods;
  const existing = scope.get(def.name) ?? [];
  if (existing.some((other) => signatureKey(other) === signatureKey(overload))) {
    reportError(state, `'${def.name}' is already defined with these parameters`, def.nameRange);
  }
  scope.set(def.name, [...existing, overload]);

  const locals: LocalVariable[] = [];
  const context: FunctionContext = { name: def.name, returnType: returns, thisStruct, thisLocal: null };
  const body = inFunctionBody(state, context, () => {
    if (thisStruct !== null) {
      context.thisLocal = declareLocal(state, "this", thisStruct.type, false, def.nameRange, true);
      locals.push(context.thisLocal);
    }
    def.params.forEach((param, i) => {
      locals.push(declareLocal(state, param.name, paramTypes[i] as Type, param.isConst, param.nameRange, true));
    });
    return checkBody(state, def.body.body);
  });
  if (returns.type !== "void" && !definitelyReturns(body)) {
    reportError(state, `not all paths of '${def.name}' return a value`, def.nameRange);
  }
  user.written = locals.map((local) => local.written?.value === true);
  user.defining = false;
  const outs = user.written.flatMap((written, i) => (written ? [i] : []));
  state.definitions.push({ name: user.jsName, params: locals.map((local) => local.jsName), outs, body });
  return overload;
}

/** Runs `check` as a function body: a scope that hides outer locals, its own loop depth, the function context. */
function inFunctionBody<T>(state: CheckState, context: FunctionContext, check: () => T): T {
  const loopDepth = state.loopDepth;
  state.loopDepth = 0;
  state.barriers.push(state.scopes.length);
  state.functionStack.push(context);
  try {
    return inScope(state, check);
  } finally {
    state.functionStack.pop();
    state.barriers.pop();
    state.loopDepth = loopDepth;
  }
}

/** Whether every path through `body` ends in a `return` (conservative: loops other than do-while never count). */
export function definitelyReturns(body: readonly TStatement[]): boolean {
  return body.some(statementReturns);
}

function statementReturns(s: TStatement): boolean {
  switch (s.type) {
    case "return":
      return true;
    case "block":
      return definitelyReturns(s.body);
    case "if":
      return s.alternate !== null && statementReturns(s.consequent) && statementReturns(s.alternate);
    case "doWhile":
      return statementReturns(s.body);
    default:
      return false;
  }
}

/** `return [value];` inside a function. */
export function checkFunctionReturn(state: CheckState, s: Return): TStatement {
  const context = state.functionStack[state.functionStack.length - 1];
  if (context === undefined) throw new Error("checkFunctionReturn outside a function");
  const t = context.returnType;
  if (s.value === null) {
    if (t.type !== "void" && !isError(t)) reportError(state, `'${context.name}' must return a value (${typeName(t)})`, s.range);
    return { type: "return", value: null };
  }
  const value = checkExpression(state, s.value, t);
  if (t.type === "void") {
    reportError(state, `void function '${context.name}' cannot return a value`, s.value.range);
    return { type: "return", value: null };
  }
  return { type: "return", value: owned(convertForAssignment(state, value, t, s.value.range)) };
}

/** Expressions that name a place: they are passed by reference when the parameter is written. */
export function isPlace(e: Expression): boolean {
  switch (e.type) {
    case "Identifier":
    case "Binding":
      return true;
    case "Member":
    case "Index":
      return isPlace(e.object);
    default:
      return false;
  }
}

/**
 * The call of user overload `overload` with already checked `args` (their
 * nodes in `argNodes`): converted arguments and the write-backs of written
 * parameters.
 */
export function userCall(
  state: CheckState,
  overload: Overload,
  args: readonly TExpr[],
  argNodes: readonly Expression[],
  range: SourceRange,
): TExpr {
  const user = overload.user;
  if (user === undefined) throw new Error("userCall: not a user function");
  if (user.defining) return errorExpression(state, `recursion is not supported ('${user.name}' calls itself)`, range);
  const passed: TExpr[] = [];
  const writeBacks: TAssign[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as TExpr;
    const param = overload.params[i] as Type;
    const node = argNodes[i] as Expression;
    if (user.written[i] === true && isPlace(node) && typeEquals(arg.valueType, param)) {
      const place = quietLValue(state, node);
      if (place === undefined) return SILENT_ERROR;
      passed.push(arg);
      writeBacks.push({
        type: "assign",
        target: place,
        value: { type: "out", fn: user.jsName, index: i, valueType: param },
        result: "new",
        valueType: param,
      });
    } else {
      const converted = convertTo(arg, param);
      passed.push(user.written[i] === true ? owned(converted) : converted);
    }
  }
  return { type: "userCall", fn: user.jsName, args: passed, writeBacks, valueType: overload.returns };
}

/** checkLValue on an argument already checked as a value: its warnings were reported then, so only new errors are kept. */
export function quietLValue(state: CheckState, node: Expression): ReturnType<typeof checkLValue> {
  const before = state.problems.length;
  const place = checkLValue(state, node, true);
  const added = state.problems.splice(before);
  state.problems.push(...added.filter((problem) => problem.severity === "error"));
  return place;
}
