// Library entries: arrays (SideFX `vex/arrays` and each function's page). Every
// function takes arrays of each element type, so its overloads are generated per
// element type, as `len`'s are (functions-core.ts). The functions that change
// their array (append, push, pop, insert, removeindex, removevalue, resize) take
// it by reference (`Overload.refs`, ADR 0005); the rest are pure and also go into
// parm expressions. Helpers: runtime-array.ts. See functions-library.ts for how
// to add a function.
import type { FunctionEntry, Overload } from "./functions.js";
import {
  DICT,
  FLOAT,
  INT,
  MATRIX,
  MATRIX2,
  MATRIX3,
  STRING,
  VECTOR,
  VECTOR2,
  VECTOR4,
  VOID,
  arrayOf,
  typeName,
  vectorSize,
  type Type,
} from "./types.js";

const VECTORS: readonly Type[] = [VECTOR2, VECTOR, VECTOR4];
const MATRICES: readonly Type[] = [MATRIX2, MATRIX3, MATRIX];

/** Element types of arrays. */
const ELEMENTS: readonly Type[] = [INT, FLOAT, ...VECTORS, ...MATRICES, STRING, DICT];

/** Element types that compare with `==`: everything but dicts. */
const COMPARABLE: readonly Type[] = ELEMENTS.filter((t) => t.type !== "dict");

/** Element types `sort`, `argsort`, `min` and `max` order. */
const ORDERED: readonly Type[] = [INT, FLOAT, STRING];

/** A type as the run-time helpers name it (runtime-arrays.ts `Tag`). */
const tag = (t: Type): string => JSON.stringify(typeName(t));

const arg = (args: readonly string[], i: number): string => args[i] ?? "undefined";

/** An overload whose first parameter, the array, is by reference. */
function changing(params: readonly Type[], returns: Type, emit: (args: readonly string[]) => string): Overload {
  return { params, refs: params.map((_, i) => i === 0), returns, emit };
}

function pure(params: readonly Type[], returns: Type, emit: (args: readonly string[]) => string): Overload {
  return { params, returns, emit };
}

/** A new array of `t` from helper JS: dict elements are copied so the result owns them. */
function owning(t: Type, js: string): string {
  return t.type === "dict" ? `h.copy(${js})` : js;
}

/** `void append(<type>&array[], <type>value)` and `(…, <type>values[])`; `push` is the same. */
function appendEntry(name: string): FunctionEntry {
  return {
    name,
    overloads: ELEMENTS.flatMap((t) => [
      changing([arrayOf(t), t], VOID, (a) => `h.apush(${arg(a, 0)}, ${arg(a, 1)})`),
      changing([arrayOf(t), arrayOf(t)], VOID, (a) => `h.aappend(${arg(a, 0)}, ${arg(a, 1)})`),
    ]),
  };
}

/** `<type> pop(<type>&array[])` and `(…, int index)`. */
function popEntry(): FunctionEntry {
  return {
    name: "pop",
    overloads: ELEMENTS.flatMap((t) => [
      changing([arrayOf(t)], t, (a) => `h.apop(${arg(a, 0)}, ${tag(t)})`),
      changing([arrayOf(t), INT], t, (a) => `h.aremoveindex(${arg(a, 0)}, ${arg(a, 1)}, ${tag(t)})`),
    ]),
  };
}

/** `void insert(<type>&array[], int index, <type>value)` and `(…, <type>values[])`. */
function insertEntry(): FunctionEntry {
  return {
    name: "insert",
    overloads: ELEMENTS.flatMap((t) => [
      changing([arrayOf(t), INT, t], VOID, (a) => `h.ainsert(${arg(a, 0)}, ${arg(a, 1)}, ${arg(a, 2)}, ${tag(t)})`),
      changing([arrayOf(t), INT, arrayOf(t)], VOID, (a) => `h.ainsertall(${arg(a, 0)}, ${arg(a, 1)}, ${arg(a, 2)}, ${tag(t)})`),
    ]),
  };
}

/** `<type> removeindex(<type>&array[], int index)`. */
function removeindexEntry(): FunctionEntry {
  return {
    name: "removeindex",
    overloads: ELEMENTS.map((t) => changing([arrayOf(t), INT], t, (a) => `h.aremoveindex(${arg(a, 0)}, ${arg(a, 1)}, ${tag(t)})`)),
  };
}

/** `int removevalue(<type>&array[], <type>value)`. */
function removevalueEntry(): FunctionEntry {
  return {
    name: "removevalue",
    overloads: COMPARABLE.map((t) => changing([arrayOf(t), t], INT, (a) => `h.aremovevalue(${arg(a, 0)}, ${arg(a, 1)})`)),
  };
}

/** `void resize(<type>&array[], int size)` and `(…, <type>value)`. */
function resizeEntry(): FunctionEntry {
  return {
    name: "resize",
    overloads: ELEMENTS.flatMap((t) => [
      changing([arrayOf(t), INT], VOID, (a) => `h.aresize(${arg(a, 0)}, ${arg(a, 1)}, ${tag(t)})`),
      changing([arrayOf(t), INT, t], VOID, (a) => `h.aresize(${arg(a, 0)}, ${arg(a, 1)}, ${tag(t)}, ${arg(a, 2)})`),
    ]),
  };
}

/** `<type>[] reverse(<type>values[])`. */
function reverseEntry(): FunctionEntry {
  return { name: "reverse", overloads: ELEMENTS.map((t) => pure([arrayOf(t)], arrayOf(t), (a) => `h.areverse(${arg(a, 0)})`)) };
}

/** `<type>[] sort(<type>values[])` of ints, floats and strings. */
function sortEntry(): FunctionEntry {
  return { name: "sort", overloads: ORDERED.map((t) => pure([arrayOf(t)], arrayOf(t), (a) => `h.asort(${arg(a, 0)})`)) };
}

/** `int[] argsort(<type>values[])` of ints, floats and strings. */
function argsortEntry(): FunctionEntry {
  return { name: "argsort", overloads: ORDERED.map((t) => pure([arrayOf(t)], arrayOf(INT), (a) => `h.aargsort(${arg(a, 0)})`)) };
}

/** `<type>[] reorder(<type>values[], int indices[])`. */
function reorderEntry(): FunctionEntry {
  return {
    name: "reorder",
    overloads: ELEMENTS.map((t) =>
      pure([arrayOf(t), arrayOf(INT)], arrayOf(t), (a) => `h.areorder(${arg(a, 0)}, ${arg(a, 1)}, ${tag(t)})`),
    ),
  };
}

/** `int find(<type>array[], <type>target[, int start[, int end]])`: the first index, or -1. */
function findEntry(): FunctionEntry {
  return {
    name: "find",
    overloads: COMPARABLE.flatMap((t) => [
      pure([arrayOf(t), t], INT, (a) => `h.afind(${arg(a, 0)}, ${arg(a, 1)}, 0, Infinity)`),
      pure([arrayOf(t), t, INT], INT, (a) => `h.afind(${arg(a, 0)}, ${arg(a, 1)}, ${arg(a, 2)}, Infinity)`),
      pure([arrayOf(t), t, INT, INT], INT, (a) => `h.afind(${arg(a, 0)}, ${arg(a, 1)}, ${arg(a, 2)}, ${arg(a, 3)})`),
    ]),
  };
}

/** `int isvalidindex(<type>array[], int index)`. */
function isvalidindexEntry(): FunctionEntry {
  return {
    name: "isvalidindex",
    overloads: ELEMENTS.map((t) => pure([arrayOf(t), INT], INT, (a) => `h.avalid(${arg(a, 0)}, ${arg(a, 1)})`)),
  };
}

/** `sum` of ints, floats and vectors (component by component). */
function sumEntry(): FunctionEntry {
  return {
    name: "sum",
    overloads: [
      pure([arrayOf(INT)], INT, (a) => `h.asumi(${arg(a, 0)})`),
      pure([arrayOf(FLOAT)], FLOAT, (a) => `h.asumf(${arg(a, 0)})`),
      ...VECTORS.map((t) => pure([arrayOf(t)], t, (a) => `h.asumv(${arg(a, 0)}, ${vectorSize(t)})`)),
    ],
  };
}

/** `avg` of floats and vectors (component by component). */
function avgEntry(): FunctionEntry {
  return {
    name: "avg",
    overloads: [
      pure([arrayOf(FLOAT)], FLOAT, (a) => `h.aavgf(${arg(a, 0)})`),
      ...VECTORS.map((t) => pure([arrayOf(t)], t, (a) => `h.aavgv(${arg(a, 0)}, ${vectorSize(t)})`)),
    ],
  };
}

/** `min` (`sign` 1) or `max` (`sign` -1) of ints, floats, strings, and vectors component by component. */
function extremeEntry(name: string, sign: number): FunctionEntry {
  return {
    name,
    overloads: [
      ...ORDERED.map((t) => pure([arrayOf(t)], t, (a) => `h.aextreme(${arg(a, 0)}, ${sign}, ${tag(t)})`)),
      ...VECTORS.map((t) => pure([arrayOf(t)], t, (a) => `h.aextremev(${arg(a, 0)}, ${sign}, ${vectorSize(t)})`)),
    ],
  };
}

/**
 * `slice(s[], start, end[, step])` and `slice(s[], hasstart, start, hasend, end,
 * step)`: the function form of `s[start:end:step]`.
 */
function sliceEntry(): FunctionEntry {
  return {
    name: "slice",
    overloads: ELEMENTS.flatMap((t) => [
      pure([arrayOf(t), INT, INT], arrayOf(t), (a) => owning(t, `h.aslice(${arg(a, 0)}, ${arg(a, 1)}, ${arg(a, 2)}, null)`)),
      pure([arrayOf(t), INT, INT, INT], arrayOf(t), (a) =>
        owning(t, `h.aslice(${arg(a, 0)}, ${arg(a, 1)}, ${arg(a, 2)}, ${arg(a, 3)})`),
      ),
      pure([arrayOf(t), INT, INT, INT, INT, INT], arrayOf(t), (a) =>
        owning(t, `h.aslice(${arg(a, 0)}, (${arg(a, 1)}) ? ${arg(a, 2)} : null, (${arg(a, 3)}) ? ${arg(a, 4)} : null, ${arg(a, 5)})`),
      ),
    ]),
  };
}

/** Array functions that need nothing but their arguments: snippets and parm expressions. */
export function arrayFunctions(): FunctionEntry[] {
  return [
    reverseEntry(),
    sortEntry(),
    argsortEntry(),
    reorderEntry(),
    findEntry(),
    isvalidindexEntry(),
    sumEntry(),
    avgEntry(),
    extremeEntry("min", 1),
    extremeEntry("max", -1),
    sliceEntry(),
  ];
}

/** Array functions that change their array (by reference): snippets only, a parm expression has no variables. */
export function arrayEditFunctions(): FunctionEntry[] {
  return [
    appendEntry("append"),
    appendEntry("push"),
    popEntry(),
    insertEntry(),
    removeindexEntry(),
    removevalueEntry(),
    resizeEntry(),
  ];
}
