// Overload resolution: which signature of a function a call means. Pure.
//
// 1. Candidates: the overloads the argument count fits.
// 2. Cost per argument: 0 for the same type, 1 for an implicit conversion
//    (int → float is the only one for arguments); any other mismatch rules the
//    overload out. The lowest total cost wins: an exact match beats one with
//    conversions, fewer conversions beat more.
// 3. A tie between overloads with different return types is broken by the type the
//    context expects: a function-style cast around the call, an assignment target
//    or a declaration, also through arithmetic (`float n = noise(p) * 2;`, see
//    `operandExpected` in check-expression.ts). An int context with no int
//    overload takes the float one (`// houdini-check`).
// 4. Still more than one: ambiguous, reported with the candidates.
//
// User functions (wave 4) resolve the same way: give them as overloads.
import type { Overload } from "./functions.js";
import { isError, typeEquals, type Type } from "./types.js";

export type Resolution =
  | { readonly type: "found"; readonly overload: Overload }
  | { readonly type: "none"; readonly candidates: readonly Overload[] }
  | { readonly type: "ambiguous"; readonly candidates: readonly Overload[] };

/** The cost of passing an argument of type `from` to a parameter of type `to`, or undefined if it cannot be passed. */
export function argumentCost(from: Type, to: Type): number | undefined {
  if (typeEquals(from, to)) return 0;
  if (from.type === "int" && to.type === "float") return 1;
  return undefined;
}

export function resolveOverload(
  overloads: readonly Overload[],
  argTypes: readonly Type[],
  expected?: Type,
): Resolution {
  let best: Overload[] = [];
  let bestCost = Infinity;
  for (const overload of overloads) {
    const cost = overloadCost(overload, argTypes);
    if (cost === undefined) continue;
    if (cost < bestCost) {
      best = [overload];
      bestCost = cost;
    } else if (cost === bestCost) {
      best.push(overload);
    }
  }
  if (best.length === 0) return { type: "none", candidates: overloads };
  if (best.length === 1) return { type: "found", overload: best[0] as Overload };
  if (expected !== undefined && !isError(expected)) {
    let matching = best.filter((overload) => typeEquals(overload.returns, expected));
    // An int context takes a float result (the assignment truncates it).
    if (matching.length === 0 && expected.type === "int") matching = best.filter((overload) => overload.returns.type === "float");
    if (matching.length === 1) return { type: "found", overload: matching[0] as Overload };
    if (matching.length > 1) best = matching;
  }
  return { type: "ambiguous", candidates: best };
}

function overloadCost(overload: Overload, argTypes: readonly Type[]): number | undefined {
  const fixed = overload.params.length;
  if (argTypes.length < fixed) return undefined;
  if (argTypes.length > fixed && overload.variadic !== true) return undefined;
  let total = 0;
  for (let i = 0; i < fixed; i++) {
    const cost = argumentCost(argTypes[i] as Type, overload.params[i] as Type);
    if (cost === undefined) return undefined;
    total += cost;
  }
  for (let i = fixed; i < argTypes.length; i++) {
    if ((argTypes[i] as Type).type === "void") return undefined;
  }
  return total;
}
