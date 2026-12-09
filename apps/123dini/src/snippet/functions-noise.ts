// Library entries: noise. See functions-library.ts for how to add a function.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, VECTOR, VECTOR4, type Type } from "./types.js";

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

/** A float and a vector overload for `params`, calling `h.<helper>` and `h.v<helper>` with the JS of `call`'s arguments. */
function floatAndVector(params: readonly Type[], helper: string, call: (args: readonly string[]) => string): Overload[] {
  return [
    { params, returns: FLOAT, emit: (args) => `h.${helper}(${call(args)})` },
    { params, returns: VECTOR, emit: (args) => `h.v${helper}(${call(args)})` },
  ];
}

/** `xnoise(pos)`: simplex noise in 0 … 1 at the positions `noise` takes, float or vector by context. */
function xnoiseEntry(): FunctionEntry {
  return {
    name: "xnoise",
    overloads: POSITIONS.flatMap(({ params, position }) => floatAndVector(params, "xnoise", (args) => position(args))),
  };
}

/**
 * `onoise` (Perlin, about -1 … 1) and `snoise` (sparse convolution, about -1.7 …
 * 1.7): at a vector, optionally with whole-cell periods per axis and with
 * turbulence (octaves), roughness and attenuation; float or vector by context.
 */
function turbulentEntry(name: "onoise" | "snoise"): FunctionEntry {
  const a = (args: readonly string[], i: number): string => args[i] ?? "0";
  return {
    name,
    overloads: [
      ...floatAndVector([VECTOR], name, (args) => a(args, 0)),
      ...floatAndVector([VECTOR, INT, FLOAT, FLOAT], name, (args) => `${a(args, 0)}, [], ${a(args, 1)}, ${a(args, 2)}, ${a(args, 3)}`),
      ...floatAndVector([VECTOR, INT, INT, INT], name, (args) => `${a(args, 0)}, [${args.slice(1, 4).join(", ")}]`),
      ...floatAndVector(
        [VECTOR, INT, INT, INT, INT, FLOAT, FLOAT],
        name,
        (args) => `${a(args, 0)}, [${args.slice(1, 4).join(", ")}], ${a(args, 4)}, ${a(args, 5)}, ${a(args, 6)}`,
      ),
    ],
  };
}

/** `pnoise`: `noise` repeating every whole number of cells per axis (0: no period); float or vector by context. */
function pnoiseEntry(): FunctionEntry {
  const list = (args: readonly string[], from: number, to: number): string => `[${args.slice(from, to).join(", ")}]`;
  const first = (args: readonly string[]): string => args[0] ?? "[]";
  return {
    name: "pnoise",
    overloads: [
      ...floatAndVector([FLOAT, INT], "pnoise", (args) => `${list(args, 0, 1)}, ${list(args, 1, 2)}`),
      ...floatAndVector([FLOAT, FLOAT, INT, INT], "pnoise", (args) => `${list(args, 0, 2)}, ${list(args, 2, 4)}`),
      ...floatAndVector([VECTOR, INT, INT, INT], "pnoise", (args) => `${first(args)}, ${list(args, 1, 4)}`),
      ...floatAndVector([VECTOR4, INT, INT, INT, INT], "pnoise", (args) => `${first(args)}, ${list(args, 1, 5)}`),
      ...floatAndVector([VECTOR, VECTOR], "pnoise", (args) => `${first(args)}, ${args[1] ?? "[]"}`),
      ...floatAndVector([VECTOR4, VECTOR4], "pnoise", (args) => `${first(args)}, ${args[1] ?? "[]"}`),
    ],
  };
}

/** `curlnoise` and `curlxnoise`: a divergence-free vector field at a vector or a vector4. */
function curlEntry(name: "curlnoise" | "curlxnoise"): FunctionEntry {
  return {
    name,
    overloads: [VECTOR, VECTOR4].map((t) => ({ params: [t], returns: VECTOR, emit: (args) => `h.${name}(${args[0] ?? "[]"})` })),
  };
}

export function noiseFunctions(): FunctionEntry[] {
  return [
    noiseEntry(),
    xnoiseEntry(),
    turbulentEntry("onoise"),
    turbulentEntry("snoise"),
    pnoiseEntry(),
    curlEntry("curlnoise"),
    curlEntry("curlxnoise"),
  ];
}
