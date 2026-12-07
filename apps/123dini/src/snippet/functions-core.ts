// The core entries of the function table: constructors and casts, `set`, `len`,
// `printf` (`array` is built into the checker: its element type is open). Conversions between vector sizes pad with {0,0,0,1} and truncate;
// between matrix sizes they pad with the identity and take the upper-left block;
// a scalar becomes a vector of copies or a matrix with it on the diagonal
// (`matrix3(1)` is the identity). See functions.ts for the entry shape.
import { functionTable, type FunctionEntry, type FunctionTable, type Overload } from "./functions.js";
import {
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
  DICT,
  arrayOf,
  componentCount,
  matrixSize,
  matrixType,
  vectorSize,
  vectorType,
  type Type,
} from "./types.js";

const VECTORS: readonly Type[] = [VECTOR2, VECTOR, VECTOR4];
const MATRICES: readonly Type[] = [MATRIX2, MATRIX3, MATRIX];

function overload(params: readonly Type[], returns: Type, emit: (args: readonly string[]) => string): Overload {
  return { params, returns, emit };
}

const arg = (args: readonly string[], i: number): string => args[i] ?? "undefined";
const identity = (args: readonly string[]): string => arg(args, 0);

/** `float × count` → an array literal of the components. */
function fromComponents(count: number, returns: Type): Overload {
  return overload(new Array<Type>(count).fill(FLOAT), returns, (args) => `[${args.join(", ")}]`);
}

function intEntry(): FunctionEntry {
  return {
    name: "int",
    overloads: [
      overload([INT], INT, identity),
      overload([FLOAT], INT, (a) => `h.ftoi(${arg(a, 0)})`),
      overload([STRING], INT, (a) => `h.atoi(${arg(a, 0)})`),
    ],
  };
}

function floatEntry(): FunctionEntry {
  return {
    name: "float",
    overloads: [
      overload([FLOAT], FLOAT, identity),
      overload([INT], FLOAT, identity),
      overload([STRING], FLOAT, (a) => `h.atof(${arg(a, 0)})`),
    ],
  };
}

function stringEntry(): FunctionEntry {
  return {
    name: "string",
    overloads: [
      overload([STRING], STRING, identity),
      overload([INT], STRING, (a) => `String(${arg(a, 0)})`),
      overload([FLOAT], STRING, (a) => `h.ftoa(${arg(a, 0)})`),
      ...[...VECTORS, ...MATRICES].map((t) => overload([t], STRING, (a) => `h.vtoa(${arg(a, 0)})`)),
    ],
  };
}

function vectorEntry(size: number): FunctionEntry {
  const returns = vectorType(size);
  const overloads: Overload[] = [
    overload([FLOAT], returns, (a) => `h.splat(${arg(a, 0)}, ${size})`),
    fromComponents(size, returns),
  ];
  for (const from of VECTORS) {
    const fromSize = vectorSize(from);
    overloads.push(overload([from], returns, fromSize === size ? identity : (a) => `h.resize(${arg(a, 0)}, ${size})`));
  }
  return { name: returns.type, overloads };
}

function matrixEntry(size: number): FunctionEntry {
  const returns = matrixType(size);
  const overloads: Overload[] = [
    overload([FLOAT], returns, (a) => `h.diag(${arg(a, 0)}, ${size})`),
    fromComponents(size * size, returns),
  ];
  for (const from of MATRICES) {
    const fromSize = matrixSize(from);
    overloads.push(
      overload([from], returns, fromSize === size ? identity : (a) => `h.mresize(${arg(a, 0)}, ${fromSize}, ${size})`),
    );
  }
  return { name: returns.type, overloads };
}

/** `set(…)`: a vector or matrix from components; a 4-component call needs the context to choose vector4 or matrix2. */
function setEntry(): FunctionEntry {
  return {
    name: "set",
    overloads: [
      fromComponents(2, VECTOR2),
      fromComponents(3, VECTOR),
      fromComponents(4, VECTOR4),
      fromComponents(4, MATRIX2),
      fromComponents(9, MATRIX3),
      fromComponents(16, MATRIX),
      ...setArrayOverloads(),
    ],
  };
}

/** Element types of arrays (`len` takes an array of each). */
const ELEMENTS: readonly Type[] = [INT, FLOAT, ...VECTORS, ...MATRICES, STRING, DICT];

/**
 * Array ↔ vector and matrix conversions (SideFX `vex/arrays`): a vector or
 * matrix to its floats, a matrix to its rows, and back. Short arrays repeat their
 * last member (`fromfloats`, `fromrows`), long ones are cut. The overloads from
 * `float[]` differ only by return type: the context chooses (`vector v = set(a);`).
 */
function setArrayOverloads(): Overload[] {
  const floats = arrayOf(FLOAT);
  const overloads: Overload[] = [];
  for (const t of [...VECTORS, ...MATRICES]) {
    overloads.push(overload([t], floats, (a) => `h.tofloats(${arg(a, 0)})`));
    overloads.push(overload([floats], t, (a) => `h.fromfloats(${arg(a, 0)}, ${componentCount(t)})`));
  }
  for (const m of MATRICES) {
    const n = matrixSize(m);
    const rows = arrayOf(vectorType(n));
    overloads.push(overload([m], rows, (a) => `h.torows(${arg(a, 0)}, ${n})`));
    overloads.push(overload([rows], m, (a) => `h.fromrows(${arg(a, 0)}, ${n})`));
  }
  return overloads;
}

/** `len`: bytes of a string in UTF-8; components of a vector or matrix; elements of an array; keys of a dict. */
function lenEntry(): FunctionEntry {
  const fixed = (t: Type, n: number): Overload => overload([t], INT, (a) => `((${arg(a, 0)}), ${n})`);
  return {
    name: "len",
    overloads: [
      overload([STRING], INT, (a) => `h.strlen(${arg(a, 0)})`),
      ...VECTORS.map((t) => fixed(t, vectorSize(t))),
      ...MATRICES.map((t) => fixed(t, matrixSize(t) * matrixSize(t))),
      ...ELEMENTS.map((t) => overload([arrayOf(t)], INT, (a) => `(${arg(a, 0)}).length`)),
      overload([DICT], INT, (a) => `(${arg(a, 0)}).size`),
    ],
  };
}

function printfEntry(): FunctionEntry {
  return {
    name: "printf",
    overloads: [
      {
        params: [STRING],
        variadic: true,
        returns: VOID,
        emit: (a) => `h.printf(ctx.log, ${arg(a, 0)}, [${a.slice(1).join(", ")}])`,
      },
    ],
  };
}

/** The core function table. */
export function coreFunctions(): FunctionTable {
  return functionTable([
    intEntry(),
    floatEntry(),
    stringEntry(),
    vectorEntry(2),
    vectorEntry(3),
    vectorEntry(4),
    matrixEntry(2),
    matrixEntry(3),
    matrixEntry(4),
    setEntry(),
    lenEntry(),
    printfEntry(),
  ]);
}

/** The table shared by every compile: built once, never changed. */
export const CORE_FUNCTIONS: FunctionTable = coreFunctions();
