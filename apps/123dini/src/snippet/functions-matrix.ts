// Library entries: matrices and rotations. See functions-library.ts for how to
// add a function, runtime-matrix.ts for the conventions (row vectors, v * M;
// quaternions {x, y, z, w}; the XFORM_* orders of math.h).
//
// `translate`, `rotate`, `scale`, `pretranslate`, `prerotate`, `prescale` and the
// void forms of `cracktransform` change their arguments, as Houdini's do
// (`void rotate(matrix &m, …)`, `Overload.refs`, ADR 0005), so they are in
// `matrixEditFunctions`, which go into the snippet table only.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, VECTOR, VECTOR2, VECTOR4, VOID, type Type } from "./types.js";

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

/**
 * A void overload assigning its first argument (the matrix, by reference)
 * `h.<helper>(args…, ...extra)`.
 */
function inPlace(params: readonly Type[], helper: string, ...extra: readonly string[]): Overload {
  return {
    params,
    refs: params.map((_, i) => i === 0),
    returns: VOID,
    emit: (a) => `(${a[0]} = h.${helper}(${[...a, ...extra].join(", ")}))`,
  };
}

/** `translate(matrix &m, vector|vector4 t)` and `pretranslate(matrix &m, vector t)`. */
function translateEntries(): FunctionEntry[] {
  return [
    { name: "translate", overloads: [VECTOR, VECTOR4].map((t) => inPlace([MATRIX, t], "mtranslate", "false")) },
    { name: "pretranslate", overloads: [inPlace([MATRIX, VECTOR], "mtranslate", "true")] },
  ];
}

/** `scale(matrix2 &m, vector2 s)`, `scale(matrix3|matrix &m, vector s)`; `prescale` without the matrix2 form. */
function scaleEntries(): FunctionEntry[] {
  const forms = (pre: boolean): Overload[] =>
    MATRICES.filter(({ n }) => !pre || n > 2).map(({ type, n }) =>
      inPlace([type, n === 2 ? VECTOR2 : VECTOR], "mscale", String(n), String(pre)),
    );
  return [
    { name: "scale", overloads: forms(false) },
    { name: "prescale", overloads: forms(true) },
  ];
}

/**
 * `rotate`/`prerotate` of a matrix3 or matrix: by an angle about a vector axis,
 * by euler angles in an order, or by an angle about XAXIS, YAXIS or ZAXIS (all
 * radians). `rotate(matrix2 &m, float amount)` too, which has no pre form.
 */
function rotateEntries(): FunctionEntry[] {
  const forms = (pre: boolean): Overload[] =>
    MATRICES.filter(({ n }) => n > 2).flatMap(({ type, n }) => [
      inPlace([type, FLOAT, VECTOR], "mrotateaxis", String(n), String(pre)),
      inPlace([type, VECTOR, INT], "mrotateeuler", String(n), String(pre)),
      inPlace([type, FLOAT, INT], "mrotateint", String(n), String(pre)),
    ]);
  return [
    { name: "rotate", overloads: [inPlace([MATRIX2, FLOAT], "mrotate2"), ...forms(false)] },
    { name: "prerotate", overloads: forms(true) },
  ];
}

/**
 * `void cracktransform(trs, xyz, pivot, pivot_rotate, xform, &t, &r, &s, &shears)`
 * and `void cracktransform(trs, xyz, pivot, xform, &t, &r, &s)`: every part at
 * once, r in degrees.
 */
function cracktransformAllEntry(): FunctionEntry {
  const refs = (before: number, after: number): boolean[] => [
    ...new Array<boolean>(before).fill(false),
    ...new Array<boolean>(after).fill(true),
  ];
  return {
    name: "cracktransform",
    overloads: [
      {
        params: [INT, INT, VECTOR, VECTOR, MATRIX, VECTOR, VECTOR, VECTOR, VECTOR],
        refs: refs(5, 4),
        returns: VOID,
        emit: (a) => `([${a[5]}, ${a[6]}, ${a[7]}, ${a[8]}] = h.cracktransformall(${a.slice(0, 5).join(", ")}))`,
      },
      {
        params: [INT, INT, VECTOR, MATRIX, VECTOR, VECTOR, VECTOR],
        refs: refs(4, 3),
        returns: VOID,
        emit: (a) => `([${a[4]}, ${a[5]}, ${a[6]}] = h.cracktransformall(${a[0]}, ${a[1]}, ${a[2]}, [0, 0, 0], ${a[3]}))`,
      },
    ],
  };
}

/** The matrix functions that change an argument: snippets only. */
export function matrixEditFunctions(): FunctionEntry[] {
  return [...translateEntries(), ...scaleEntries(), ...rotateEntries(), cracktransformAllEntry()];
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
