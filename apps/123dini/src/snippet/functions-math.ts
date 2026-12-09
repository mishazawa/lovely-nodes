// Library entries: math. See functions-library.ts for how to add a function.
//
// Scalar functions of floats, most with vector overloads that work component by
// component (`floor(@P)`), and int overloads where Houdini's keep an int (`abs`,
// `sign`, `min`, `max`, `clamp`, `select`). Functions of whole vectors
// (`length`, `dot`, …) are in functions-vector.ts.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, STRING, VECTOR, VECTOR2, VECTOR4, type Type } from "./types.js";

const VECTORS: readonly Type[] = [VECTOR2, VECTOR, VECTOR4];
const MATRICES: readonly Type[] = [MATRIX2, MATRIX3, MATRIX];

/** The most arguments `min` and `max` take: Houdini's take any number; fixed overloads stand in. */
const MAX_MINMAX_ARGS = 8;

const repeat = (t: Type, count: number): Type[] => new Array<Type>(count).fill(t);

/** An overload whose every parameter and result are `t`, calling the JS function `fn`. */
function same(t: Type, count: number, fn: string): Overload {
  return { params: repeat(t, count), returns: t, emit: (args) => `${fn}(${args.join(", ")})` };
}

/** `same`, calling helper `h.<helper>`. */
function uniform(t: Type, count: number, helper: string): Overload {
  return same(t, count, `h.${helper}`);
}

/** One overload per vector size, running scalar `fn` on each component (`h.each1`, …). */
function vectorOverloads(count: 1 | 2 | 3, fn: string): Overload[] {
  return VECTORS.map((t): Overload => ({
    params: repeat(t, count),
    returns: t,
    emit: (args) => `h.each${count}(${args.join(", ")}, ${fn})`,
  }));
}

/** A float overload of `fn` and its component-by-component vector overloads. */
function componentwise(name: string, count: 1 | 2 | 3, fn: string): FunctionEntry {
  return { name, overloads: [same(FLOAT, count, fn), ...vectorOverloads(count, fn)] };
}

function vectorThenFloats(t: Type, floats: number, emit: (args: readonly string[]) => string): Overload {
  return { params: [t, ...repeat(FLOAT, floats)], returns: t, emit };
}

function fitEntry(): FunctionEntry {
  return { name: "fit", overloads: [uniform(FLOAT, 5, "fit"), ...VECTORS.map((t) => uniform(t, 5, "fitv"))] };
}

function efitEntry(): FunctionEntry {
  return { name: "efit", overloads: [uniform(FLOAT, 5, "efit"), ...VECTORS.map((t) => uniform(t, 5, "efitv"))] };
}

function clampEntry(): FunctionEntry {
  return {
    name: "clamp",
    overloads: [
      uniform(INT, 3, "clamp"),
      uniform(FLOAT, 3, "clamp"),
      ...vectorOverloads(3, "h.clamp"),
      ...VECTORS.map((t) => vectorThenFloats(t, 2, (a) => `h.clampvs(${a.join(", ")})`)),
    ],
  };
}

function extremumEntry(name: "min" | "max"): FunctionEntry {
  const math = name === "min" ? "Math.min" : "Math.max";
  const overloads: Overload[] = [];
  for (let count = 2; count <= MAX_MINMAX_ARGS; count++) {
    overloads.push(same(INT, count, math), same(FLOAT, count, math));
    for (const t of VECTORS) overloads.push(uniform(t, count, name === "min" ? "vmin" : "vmax"));
  }
  return { name, overloads };
}

function absEntry(): FunctionEntry {
  const int: Overload = { params: [INT], returns: INT, emit: (a) => `(Math.abs(${a[0]}) | 0)` };
  return { name: "abs", overloads: [int, ...componentwise("abs", 1, "Math.abs").overloads] };
}

function signEntry(): FunctionEntry {
  return { name: "sign", overloads: [same(INT, 1, "Math.sign"), ...componentwise("sign", 1, "Math.sign").overloads] };
}

function lerpEntry(): FunctionEntry {
  const byFloat = VECTORS.map((t): Overload => ({ params: [t, t, FLOAT], returns: t, emit: (a) => `h.lerpvs(${a.join(", ")})` }));
  return { name: "lerp", overloads: [...componentwise("lerp", 3, "h.lerp").overloads, ...byFloat] };
}

function smoothEntry(): FunctionEntry {
  return { name: "smooth", overloads: [uniform(FLOAT, 3, "smooth"), uniform(FLOAT, 4, "smooth")] };
}

function selectEntry(): FunctionEntry {
  const overloads = [INT, FLOAT, STRING, ...VECTORS, ...MATRICES].map(
    (t): Overload => ({ params: [INT, t, t], returns: t, emit: (a) => `h.select(${a.join(", ")})` }),
  );
  return { name: "select", overloads };
}

function powEntry(): FunctionEntry {
  const byFloat = VECTORS.map((t) => vectorThenFloats(t, 1, (a) => `h.eachs(${a.join(", ")}, Math.pow)`));
  return { name: "pow", overloads: [...componentwise("pow", 2, "Math.pow").overloads, ...byFloat] };
}

function atanEntry(): FunctionEntry {
  return {
    name: "atan",
    overloads: [...componentwise("atan", 1, "Math.atan").overloads, ...componentwise("atan", 2, "Math.atan2").overloads],
  };
}

function floatTestEntry(name: "isnan" | "isfinite"): FunctionEntry {
  return { name, overloads: [{ params: [FLOAT], returns: INT, emit: (a) => `h.${name}(${a[0]})` }] };
}

export function mathFunctions(): FunctionEntry[] {
  return [
    fitEntry(),
    componentwise("fit01", 3, "h.fit01"),
    componentwise("fit10", 3, "h.fit10"),
    componentwise("fit11", 3, "h.fit11"),
    efitEntry(),
    clampEntry(),
    extremumEntry("min"),
    extremumEntry("max"),
    absEntry(),
    signEntry(),
    lerpEntry(),
    smoothEntry(),
    selectEntry(),
    componentwise("floor", 1, "Math.floor"),
    componentwise("ceil", 1, "Math.ceil"),
    componentwise("round", 1, "h.round"),
    componentwise("rint", 1, "h.rint"),
    componentwise("trunc", 1, "Math.trunc"),
    componentwise("frac", 1, "h.frac"),
    powEntry(),
    componentwise("sqrt", 1, "Math.sqrt"),
    componentwise("cbrt", 1, "Math.cbrt"),
    componentwise("exp", 1, "Math.exp"),
    componentwise("log", 1, "Math.log"),
    componentwise("log10", 1, "Math.log10"),
    componentwise("sin", 1, "Math.sin"),
    componentwise("cos", 1, "Math.cos"),
    componentwise("tan", 1, "Math.tan"),
    componentwise("asin", 1, "Math.asin"),
    componentwise("acos", 1, "Math.acos"),
    atanEntry(),
    componentwise("atan2", 2, "Math.atan2"),
    componentwise("sinh", 1, "Math.sinh"),
    componentwise("cosh", 1, "Math.cosh"),
    componentwise("tanh", 1, "Math.tanh"),
    componentwise("radians", 1, "h.radians"),
    componentwise("degrees", 1, "h.degrees"),
    floatTestEntry("isnan"),
    floatTestEntry("isfinite"),
  ];
}
