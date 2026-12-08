// Library entries: spatial queries, the points of an input nearest to a
// position. They read geometry, so they are not in the table of parm
// expressions. See functions-library.ts for how to add a function, and
// runtime-spatial.ts for the search structure behind them.
//
// A geometry argument is an input number, as for `point`; Houdini's string form
// (`"opinput:1"`) is not supported here. `pcfind`'s overloads with
// `float &distances[]` fill the caller's array (`Overload.refs`, ADR 0005).
import type { FunctionEntry, Overload } from "./functions.js";
import { arrayOf, FLOAT, INT, STRING, VECTOR, type Type } from "./types.js";

const INT_ARRAY = arrayOf(INT);
const FLOAT_ARRAY = arrayOf(FLOAT);

/** The helpers' default for an argument a shorter overload leaves out. */
const ALL_POINTS = '""';
const NO_LIMIT = "Infinity";

/**
 * An overload of a query helper: `params` are the snippet's; `helperArgs` the
 * helper's arguments after the search and the inputs, each the index of a
 * snippet argument or the JS of a default.
 */
function queryOverload(helper: string, params: readonly Type[], returns: Type, helperArgs: readonly (number | string)[]): Overload {
  return {
    params,
    returns,
    emit: (args) => {
      const values = helperArgs.map((arg) => (typeof arg === "number" ? (args[arg] as string) : arg));
      return `h.${helper}(ctx.pointSearch, ctx.inputs, ${values.join(", ")})`;
    },
  };
}

/** `int nearpoint(geometry, [string ptgroup,] vector pt [, float maxdist])`: the nearest point, or -1. */
function nearpointEntry(): FunctionEntry {
  return {
    name: "nearpoint",
    overloads: [
      queryOverload("nearpoint", [INT, VECTOR], INT, [0, ALL_POINTS, 1, NO_LIMIT]),
      queryOverload("nearpoint", [INT, VECTOR, FLOAT], INT, [0, ALL_POINTS, 1, 2]),
      queryOverload("nearpoint", [INT, STRING, VECTOR], INT, [0, 1, 2, NO_LIMIT]),
      queryOverload("nearpoint", [INT, STRING, VECTOR, FLOAT], INT, [0, 1, 2, 3]),
    ],
  };
}

/** `int[] nearpoints(geometry, [string ptgroup,] vector pt, float maxdist [, int maxpts])`: nearest first. */
function nearpointsEntry(): FunctionEntry {
  return {
    name: "nearpoints",
    overloads: [
      queryOverload("nearpoints", [INT, VECTOR, FLOAT], INT_ARRAY, [0, ALL_POINTS, 1, 2, NO_LIMIT]),
      queryOverload("nearpoints", [INT, VECTOR, FLOAT, INT], INT_ARRAY, [0, ALL_POINTS, 1, 2, 3]),
      queryOverload("nearpoints", [INT, STRING, VECTOR, FLOAT], INT_ARRAY, [0, 1, 2, 3, NO_LIMIT]),
      queryOverload("nearpoints", [INT, STRING, VECTOR, FLOAT, INT], INT_ARRAY, [0, 1, 2, 3, 4]),
    ],
  };
}

/** The `pcfind` overload whose last parameter is `float &distances[]`, filled in place. */
function withDistances(overload: Overload): Overload {
  return { ...overload, refs: overload.params.map((_, i) => i === overload.params.length - 1) };
}

/**
 * `int[] pcfind(geometry, [string ptgroup,] string channel, vector P, float radius, int maxpoints [, float &distances[]])`:
 * nearest first; `distances` becomes the distance of each.
 */
function pcfindEntry(): FunctionEntry {
  return {
    name: "pcfind",
    overloads: [
      queryOverload("pcfind", [INT, STRING, VECTOR, FLOAT, INT], INT_ARRAY, [0, ALL_POINTS, 1, 2, 3, 4]),
      queryOverload("pcfind", [INT, STRING, STRING, VECTOR, FLOAT, INT], INT_ARRAY, [0, 1, 2, 3, 4, 5]),
      withDistances(queryOverload("pcfinddistances", [INT, STRING, VECTOR, FLOAT, INT, FLOAT_ARRAY], INT_ARRAY, [0, ALL_POINTS, 1, 2, 3, 4, 5])),
      withDistances(queryOverload("pcfinddistances", [INT, STRING, STRING, VECTOR, FLOAT, INT, FLOAT_ARRAY], INT_ARRAY, [0, 1, 2, 3, 4, 5, 6])),
    ],
  };
}

export function spatialFunctions(): FunctionEntry[] {
  return [nearpointEntry(), nearpointsEntry(), pcfindEntry()];
}
