// Library entries: hash-style randoms. See functions-library.ts for how to add a function.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, VECTOR, VECTOR2, VECTOR4, vectorSize, type Type } from "./types.js";

/** Overloads for one argument list, one per result type; the context chooses among them. */
function byResult(params: readonly Type[], results: readonly Type[], helper: string, call: (args: readonly string[]) => string): Overload[] {
  return results.map((returns) => ({
    params,
    returns,
    emit: (args: readonly string[]) =>
      returns === FLOAT ? `h.${helper}(${call(args)})` : `h.v${helper}(${call(args)}, ${vectorSize(returns)})`,
  }));
}

const floats = (args: readonly string[]): string => `[${args.join(", ")}]`;
const asIs = (args: readonly string[]): string => args[0] ?? "[]";

/**
 * `rand(seed)`: a number in 0 … 1 (1 excluded) from a float, two floats, a
 * vector2, a vector or a vector4; the smallest change of the seed gives an
 * unrelated number. A float, vector2, vector or vector4 by context.
 */
function randEntry(): FunctionEntry {
  const results = [FLOAT, VECTOR2, VECTOR, VECTOR4];
  return {
    name: "rand",
    overloads: [
      ...byResult([FLOAT], results, "rand", floats),
      ...byResult([FLOAT, FLOAT], results, "rand", floats),
      ...byResult([VECTOR2], results, "rand", asIs),
      ...byResult([VECTOR], results, "rand", asIs),
      ...byResult([VECTOR4], results, "rand", asIs),
    ],
  };
}

/**
 * `random(position)`: a number in 0 … 1 (1 excluded) from the integer lattice
 * cell of the position (floats are floored), at 1 to 4 dimensions. A float,
 * vector or vector4 by context; a vector2 from one int, as SideFX lists.
 */
function randomEntry(): FunctionEntry {
  const results = [FLOAT, VECTOR, VECTOR4];
  return {
    name: "random",
    overloads: [
      ...byResult([INT], [FLOAT, VECTOR2, VECTOR, VECTOR4], "random", floats),
      ...byResult([FLOAT], results, "random", floats),
      ...byResult([INT, INT], results, "random", floats),
      ...byResult([FLOAT, FLOAT], results, "random", floats),
      ...byResult([VECTOR], results, "random", asIs),
      ...byResult([VECTOR4], results, "random", asIs),
    ],
  };
}

export function randomFunctions(): FunctionEntry[] {
  return [randEntry(), randomEntry()];
}
