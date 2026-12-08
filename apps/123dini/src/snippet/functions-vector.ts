// Library entries: functions of whole vectors (length, dot, cross, …). See
// functions-library.ts for how to add a function. Component-by-component math
// (`floor(@P)`, `lerp`, `min` of several vectors) is in functions-math.ts.
//
// `setcomp` is not here yet: it changes its first argument in place, as Houdini's
// does, and waits for by-reference arguments of library functions.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, VECTOR, VECTOR2, VECTOR4, matrixSize, type Type } from "./types.js";

const VECTORS: readonly Type[] = [VECTOR2, VECTOR, VECTOR4];
const MATRICES: readonly Type[] = [MATRIX2, MATRIX3, MATRIX];

/** One overload per vector size: `params(t)` in, `returns(t)` out, calling `h.<helper>`. */
function perVector(
  helper: string,
  params: (t: Type) => Type[],
  returns: (t: Type) => Type,
): Overload[] {
  return VECTORS.map((t): Overload => ({ params: params(t), returns: returns(t), emit: (a) => `h.${helper}(${a.join(", ")})` }));
}

const toFloat = (): Type => FLOAT;
const same = (t: Type): Type => t;

/** A float of one vector, for every size. */
function ofVector(name: string, helper: string): FunctionEntry {
  return { name, overloads: perVector(helper, (t) => [t], toFloat) };
}

/** A float of two vectors of one size. */
function ofTwoVectors(name: string, helper: string): FunctionEntry {
  return { name, overloads: perVector(helper, (t) => [t, t], toFloat) };
}

function lengthEntry(): FunctionEntry {
  const float: Overload = { params: [FLOAT], returns: FLOAT, emit: (a) => `Math.abs(${a[0]})` };
  return { name: "length", overloads: [float, ...ofVector("length", "vlength").overloads] };
}

function length2Entry(): FunctionEntry {
  const float: Overload = { params: [FLOAT], returns: FLOAT, emit: (a) => `((${a[0]}) ** 2)` };
  return { name: "length2", overloads: [float, ...ofVector("length2", "vlength2").overloads] };
}

function getcompEntry(): FunctionEntry {
  const vectors = perVector("getcomp", (t) => [t, INT], toFloat);
  const matrices = MATRICES.map(
    (t): Overload => ({
      params: [t, INT, INT],
      returns: FLOAT,
      emit: (a) => `h.getcompm(${a.join(", ")}, ${matrixSize(t)})`,
    }),
  );
  return { name: "getcomp", overloads: [...vectors, ...matrices] };
}

export function vectorFunctions(): FunctionEntry[] {
  return [
    lengthEntry(),
    length2Entry(),
    ofTwoVectors("distance", "vdistance"),
    ofTwoVectors("distance2", "vdistance2"),
    { name: "normalize", overloads: perVector("normalize", (t) => [t], same) },
    ofTwoVectors("dot", "dot"),
    { name: "cross", overloads: [{ params: [VECTOR, VECTOR], returns: VECTOR, emit: (a) => `h.cross(${a.join(", ")})` }] },
    getcompEntry(),
    // `min`/`max` of one vector; of several arguments they are in functions-math.ts.
    ofVector("min", "compmin"),
    ofVector("max", "compmax"),
    ofVector("avg", "compavg"),
    ofVector("sum", "compsum"),
    { name: "reflect", overloads: [{ params: [VECTOR, VECTOR], returns: VECTOR, emit: (a) => `h.reflect(${a.join(", ")})` }] },
    {
      name: "refract",
      overloads: [{ params: [VECTOR, VECTOR, FLOAT], returns: VECTOR, emit: (a) => `h.refract(${a.join(", ")})` }],
    },
  ];
}
