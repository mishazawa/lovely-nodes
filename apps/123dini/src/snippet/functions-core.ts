// The core entries of the function table: constructors and casts, `set`, `len`,
// `printf`. Conversions between vector sizes pad with {0,0,0,1} and truncate;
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
    ],
  };
}

/** `len`: bytes of a string in UTF-8; components of a vector or matrix. */
function lenEntry(): FunctionEntry {
  const fixed = (t: Type, n: number): Overload => overload([t], INT, (a) => `((${arg(a, 0)}), ${n})`);
  return {
    name: "len",
    overloads: [
      overload([STRING], INT, (a) => `h.strlen(${arg(a, 0)})`),
      ...VECTORS.map((t) => fixed(t, vectorSize(t))),
      ...MATRICES.map((t) => fixed(t, matrixSize(t) * matrixSize(t))),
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
