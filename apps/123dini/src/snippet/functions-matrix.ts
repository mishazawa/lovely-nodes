// Library entries: matrices and rotations. See functions-library.ts for how to
// add a function, runtime-matrix.ts for the conventions (row vectors, v * M;
// quaternions {x, y, z, w}; the XFORM_* orders of math.h).
//
// Not here yet: `translate`, `rotate`, `scale`, `pretranslate`, `prerotate`,
// `prescale` and the by-reference forms of `cracktransform` change their
// arguments in Houdini (`void rotate(matrix &m, …)`); they come with by-reference
// parameters of library functions.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, VECTOR, VECTOR4, type Type } from "./types.js";

const MATRICES: readonly { readonly type: Type; readonly n: number }[] = [
  { type: MATRIX2, n: 2 },
  { type: MATRIX3, n: 3 },
  { type: MATRIX, n: 4 },
];

/** An overload calling `h.<helper>(args…, ...extra)`. */
function call(params: readonly Type[], returns: Type, helper: string, ...extra: readonly string[]): Overload {
  return { params, returns, emit: (args) => `h.${helper}(${[...args, ...extra].join(", ")})` };
}

/** `ident()`: the identity of the matrix type the context asks for. */
function identEntry(): FunctionEntry {
  return { name: "ident", overloads: MATRICES.map(({ type, n }) => call([], type, "diag", "1", String(n))) };
}

/** `transpose`, `invert` (matrix → same matrix) and `determinant` (matrix → float). */
function perMatrixEntries(): FunctionEntry[] {
  return [
    { name: "transpose", overloads: MATRICES.map(({ type, n }) => call([type], type, "mtranspose", String(n))) },
    { name: "invert", overloads: MATRICES.map(({ type, n }) => call([type], type, "minvert", String(n))) },
    { name: "determinant", overloads: MATRICES.map(({ type, n }) => call([type], FLOAT, "mdeterminant", String(n))) },
  ];
}

/** `maketransform`: the frame forms, the rotation-only form and the trs forms (degrees). */
function maketransformEntry(): FunctionEntry {
  const trs: Overload[] = [];
  for (let extra = 0; extra <= 4; extra++) {
    trs.push(call([INT, INT, VECTOR, VECTOR, ...new Array<Type>(extra).fill(VECTOR)], MATRIX, "maketransform"));
  }
  return {
    name: "maketransform",
    overloads: [
      call([VECTOR, VECTOR], MATRIX3, "framexform"),
      call([INT, VECTOR], MATRIX3, "eulerxform"),
      call([VECTOR, VECTOR, VECTOR], MATRIX, "framexform4"),
      ...trs,
    ],
  };
}

/** `cracktransform(trs, xyz, c, pivot[, pivot_rotate], m)`: one part of `m` as a vector. */
function cracktransformEntry(): FunctionEntry {
  return {
    name: "cracktransform",
    overloads: [
      call([INT, INT, INT, VECTOR, VECTOR, MATRIX], VECTOR, "cracktransform"),
      {
        params: [INT, INT, INT, VECTOR, MATRIX],
        returns: VECTOR,
        emit: (a) => `h.cracktransform(${a[0]}, ${a[1]}, ${a[2]}, ${a[3]}, [0, 0, 0], ${a[4]})`,
      },
    ],
  };
}

/** `lookat`: a matrix3, or with a rotation order the euler angles of it (radians). */
function lookatEntry(): FunctionEntry {
  return {
    name: "lookat",
    overloads: [
      call([VECTOR, VECTOR], MATRIX3, "lookat"),
      call([VECTOR, VECTOR, FLOAT], MATRIX3, "lookatroll"),
      call([VECTOR, VECTOR, VECTOR], MATRIX3, "lookat"),
      { params: [VECTOR, VECTOR, FLOAT, INT], returns: VECTOR, emit: (a) => `h.mtoeuler(h.lookatroll(${a[0]}, ${a[1]}, ${a[2]}), ${a[3]})` },
      { params: [VECTOR, VECTOR, VECTOR, INT], returns: VECTOR, emit: (a) => `h.mtoeuler(h.lookat(${a[0]}, ${a[1]}, ${a[2]}), ${a[3]})` },
    ],
  };
}

/** Quaternion functions: `quaternion`, `qrotate`, `qmultiply`, `qinvert`, `qconvert`, euler conversions, `dihedral`. */
function quaternionEntries(): FunctionEntry[] {
  return [
    {
      name: "quaternion",
      overloads: [
        call([MATRIX3], VECTOR4, "qfrommatrix"),
        call([FLOAT, VECTOR], VECTOR4, "qangleaxis"),
        call([VECTOR], VECTOR4, "qfromaxis"),
      ],
    },
    { name: "qrotate", overloads: [call([VECTOR4, VECTOR], VECTOR, "qrotate")] },
    { name: "qmultiply", overloads: [call([VECTOR4, VECTOR4], VECTOR4, "qmultiply")] },
    { name: "qinvert", overloads: [call([VECTOR4], VECTOR4, "qinvert")] },
    {
      name: "qconvert",
      overloads: [
        call([VECTOR4], MATRIX3, "qtomatrix"),
        call([VECTOR4], VECTOR, "qtoangleaxis"),
        call([VECTOR4, VECTOR], MATRIX, "qtomatrix4"),
      ],
    },
    { name: "eulertoquaternion", overloads: [call([VECTOR, INT], VECTOR4, "eulertoq")] },
    { name: "quaterniontoeuler", overloads: [call([VECTOR4, INT], VECTOR, "qtoeuler")] },
    {
      name: "dihedral",
      overloads: [call([VECTOR, VECTOR], MATRIX3, "dihedralm"), call([VECTOR, VECTOR], VECTOR4, "dihedralq")],
    },
  ];
}

/** `slerp` of two quaternions, matrix3s or matrices. The array forms are not built yet. */
function slerpEntry(): FunctionEntry {
  return {
    name: "slerp",
    overloads: [
      call([VECTOR4, VECTOR4, FLOAT], VECTOR4, "qslerp"),
      call([MATRIX3, MATRIX3, FLOAT], MATRIX3, "mslerp", "3"),
      call([MATRIX, MATRIX, FLOAT], MATRIX, "mslerp", "4"),
    ],
  };
}

export function matrixFunctions(): FunctionEntry[] {
  return [
    identEntry(),
    ...perMatrixEntries(),
    maketransformEntry(),
    cracktransformEntry(),
    lookatEntry(),
    ...quaternionEntries(),
    slerpEntry(),
  ];
}
