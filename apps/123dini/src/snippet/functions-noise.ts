// Library entries: noise. See functions-library.ts for how to add a function.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, VECTOR, VECTOR4, type Type } from "./types.js";

/** The positions `noise` takes, and the JS of the position as an array of numbers. */
const POSITIONS: readonly { readonly params: readonly Type[]; readonly position: (args: readonly string[]) => string }[] = [
  { params: [FLOAT], position: (args) => `[${args.join(", ")}]` },
  { params: [FLOAT, FLOAT], position: (args) => `[${args.join(", ")}]` },
  { params: [VECTOR], position: (args) => args[0] ?? "[]" },
  { params: [VECTOR4], position: (args) => args[0] ?? "[]" },
];

/**
 * `noise(pos)`: Perlin-style noise in 0 … 1 at a float, two floats, a vector or
 * a vector4, as a float or as a vector of three unrelated noises. The context
 * chooses float or vector (`float n = noise(@P);`, `vector(noise(@P))`).
 */
function noiseEntry(): FunctionEntry {
  const overloads: Overload[] = [];
  for (const { params, position } of POSITIONS) {
    overloads.push({ params, returns: FLOAT, emit: (args) => `h.noise(${position(args)})` });
    overloads.push({ params, returns: VECTOR, emit: (args) => `h.vnoise(${position(args)})` });
  }
  return { name: "noise", overloads };
}

export function noiseFunctions(): FunctionEntry[] {
  return [noiseEntry()];
}
