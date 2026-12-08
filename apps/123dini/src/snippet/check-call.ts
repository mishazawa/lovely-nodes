// Calls and casts. A call looks its name up in the function table and resolves
// the overload (functions-resolve.ts). A function-style cast `vector(x)` is a call
// to the constructor entry whose argument is checked expecting that type, so
// `vector(f())` chooses `f`'s vector overload; a C-style cast `(vector)x` is the
// same call. `array(…)` is built in (check-array.ts), and a cast around it
// (`vector(array(…))`) chooses its element type. A struct name called is its
// constructor (check-struct.ts); user functions are overloads like the table's,
// called by reference (check-function.ts). A library overload with `refs`
// (`push`, `resize`) takes those arguments by reference: each must be a place of
// exactly the parameter's type.
import type { Call, Cast, Expression } from "./ast.js";
import { checkArrayCall } from "./check-array.js";
import { checkChannel, isChannelFunction } from "./check-channel.js";
import { isPlace, lookupFunctions, quietLValue, userCall } from "./check-function.js";
import { checkStructConstructor } from "./check-struct.js";
import { convertTo, owned } from "./check-convert.js";
import { checkExpression } from "./check-expression.js";
import { errorExpression, SILENT_ERROR, type CheckState } from "./check-state.js";
import { signatureText, type Overload } from "./functions.js";
import { resolveOverload } from "./functions-resolve.js";
import type { SourceRange } from "./problems.js";
import type { TExpr, TLValue } from "./typed.js";
import { arrayOf, isError, typeEquals, typeFromName, typeName, type Type } from "./types.js";

/** Type names that are also cast functions. Aliases (point, normal, …) are not: `point()` is a library function. */
const CAST_NAMES: ReadonlySet<string> = new Set([
  "int", "float", "string", "vector2", "vector", "vector4", "matrix2", "matrix3", "matrix",
]);

export function checkCall(state: CheckState, e: Call, expected?: Type): TExpr {
  if (isChannelFunction(e.callee)) return checkChannel(state, e);
  if (e.callee === "array") return checkArrayCall(state, e, expected);
  const struct = state.structs.get(e.callee);
  if (struct !== undefined) return checkStructConstructor(state, struct, e);
  const castType = CAST_NAMES.has(e.callee) ? typeFromName(e.callee) : undefined;
  const only = e.args.length === 1 ? e.args[0] : undefined;
  if (castType !== undefined && only?.type === "Call" && only.callee === "array") {
    return checkArrayCall(state, only, arrayOf(castType));
  }
  return callFunction(state, e.callee, e.calleeRange, e.args, e.range, castType ?? expected, castType);
}

export function checkCast(state: CheckState, e: Cast): TExpr {
  const target = typeFromName(e.target.name);
  if (e.target.isArray) return errorExpression(state, "array casts are not supported yet", e.target.range);
  if (target === undefined || !CAST_NAMES.has(target.type)) {
    return errorExpression(state, `cannot cast to ${e.target.name}`, e.target.range);
  }
  return callFunction(state, target.type, e.target.range, [e.operand], e.range, target, target);
}

function callFunction(
  state: CheckState,
  name: string,
  nameRange: SourceRange,
  argNodes: readonly Expression[],
  range: SourceRange,
  expected: Type | undefined,
  argExpected: Type | undefined,
): TExpr {
  const overloads = lookupFunctions(state, name);
  const args = argNodes.map((arg) => checkExpression(state, arg, argNodes.length === 1 ? argExpected : undefined));
  if (overloads === undefined) return errorExpression(state, `unknown function '${name}'`, nameRange);
  if (args.some((arg) => isError(arg.valueType))) return SILENT_ERROR;
  const argTypes = args.map((arg) => arg.valueType);
  const resolution = resolveOverload(overloads, argTypes, expected);
  const called = `${name}(${argTypes.map(typeName).join(", ")})`;
  if (resolution.type === "none") {
    return errorExpression(state, `no version of ${name}() takes (${argTypes.map(typeName).join(", ")}); ${candidateList(name, resolution.candidates)}`, range);
  }
  if (resolution.type === "ambiguous") {
    return errorExpression(state, `ambiguous call ${called}; ${candidateList(name, resolution.candidates)}`, range);
  }
  if (resolution.overload.user !== undefined) return userCall(state, resolution.overload, args, argNodes, range);
  if (resolution.overload.refs !== undefined) return refCall(state, name, resolution.overload, args, argNodes);
  return {
    type: "call",
    overload: resolution.overload,
    args: args.map((arg, i) => convertArgument(arg, resolution.overload, i)),
    valueType: resolution.overload.returns,
  };
}

/**
 * A library call with by-reference parameters: each such argument must name a
 * place of the parameter's type. The other arguments that are arrays or dicts are
 * passed owned (copied unless new): such a call usually stores them (`push(a, d)`).
 */
function refCall(state: CheckState, name: string, overload: Overload, args: readonly TExpr[], argNodes: readonly Expression[]): TExpr {
  const places: (TLValue | null)[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as TExpr;
    const node = argNodes[i] as Expression;
    const param = overload.params[i] as Type;
    if (overload.refs?.[i] !== true) {
      places.push(null);
      continue;
    }
    if (!isPlace(node) || !typeEquals(arg.valueType, param)) {
      return errorExpression(state, `${name}() changes its argument ${i + 1}: it must be a variable, attribute, element or member of type ${typeName(param)}`, node.range);
    }
    const place = quietLValue(state, node);
    if (place === undefined) return SILENT_ERROR;
    places.push(place);
  }
  return {
    type: "refCall",
    overload,
    args: args.map((arg, i) => (places[i] === null ? owned(convertArgument(arg, overload, i)) : arg)),
    places,
    valueType: overload.returns,
  };
}

function convertArgument(arg: TExpr, overload: Overload, index: number): TExpr {
  const param = overload.params[index];
  return param === undefined ? arg : convertTo(arg, param);
}

function candidateList(name: string, candidates: readonly Overload[]): string {
  return `candidates: ${candidates.map((candidate) => signatureText(name, candidate)).join("; ")}`;
}
