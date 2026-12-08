// Library entries: math. See functions-library.ts for how to add a function.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, VECTOR, VECTOR2, VECTOR4, type Type } from "./types.js";

const VECTORS: readonly Type[] = [VECTOR2, VECTOR, VECTOR4];

/** An overload whose every parameter and result are `t`, calling helper `h.<helper>`. */
function uniform(t: Type, count: number, helper: string): Overload {
  return { params: new Array<Type>(count).fill(t), returns: t, emit: (args) => `h.${helper}(${args.join(", ")})` };
}

/** `fit(value, omin, omax, nmin, nmax)`: floats, or vectors component by component. */
function fitEntry(): FunctionEntry {
  return { name: "fit", overloads: [uniform(FLOAT, 5, "fit"), ...VECTORS.map((t) => uniform(t, 5, "fitv"))] };
}

export function mathFunctions(): FunctionEntry[] {
  return [fitEntry()];
}
