// The semantic types of the snippet language (SideFX `vex/lang`, "Data types"):
// what the checker gives every expression. Plain data, discriminated on `type`.
// Aliases written in source (point, normal, color → vector; hpoint → vector4;
// integer → int) resolve to these; they never appear as types of their own.

/** Types without parameters. `dict` and `void` are listed for the whole language; not every one is implemented yet. */
export type PrimitiveTypeName =
  | "int"
  | "float"
  | "vector2"
  | "vector"
  | "vector4"
  | "matrix2"
  | "matrix3"
  | "matrix"
  | "string"
  | "dict"
  | "void";

export type PrimitiveType = { readonly type: PrimitiveTypeName };
export type ArrayType = { readonly type: "array"; readonly element: Type };
export type StructField = { readonly name: string; readonly valueType: Type };
export type StructType = { readonly type: "struct"; readonly name: string; readonly fields: readonly StructField[] };
/** The type of an expression that already has a reported problem: suppresses follow-on errors. */
export type ErrorType = { readonly type: "error" };

export type Type = PrimitiveType | ArrayType | StructType | ErrorType;

export const INT: PrimitiveType = { type: "int" };
export const FLOAT: PrimitiveType = { type: "float" };
export const VECTOR2: PrimitiveType = { type: "vector2" };
export const VECTOR: PrimitiveType = { type: "vector" };
export const VECTOR4: PrimitiveType = { type: "vector4" };
export const MATRIX2: PrimitiveType = { type: "matrix2" };
export const MATRIX3: PrimitiveType = { type: "matrix3" };
export const MATRIX: PrimitiveType = { type: "matrix" };
export const STRING: PrimitiveType = { type: "string" };
export const DICT: PrimitiveType = { type: "dict" };
export const VOID: PrimitiveType = { type: "void" };
export const ERROR: ErrorType = { type: "error" };

export function arrayOf(element: Type): ArrayType {
  return { type: "array", element };
}

const BY_NAME: Readonly<Record<string, PrimitiveType>> = {
  int: INT,
  integer: INT,
  float: FLOAT,
  vector2: VECTOR2,
  vector: VECTOR,
  point: VECTOR,
  normal: VECTOR,
  color: VECTOR,
  vector4: VECTOR4,
  hpoint: VECTOR4,
  matrix2: MATRIX2,
  matrix3: MATRIX3,
  matrix: MATRIX,
  string: STRING,
  dict: DICT,
  void: VOID,
};

/** The type a type keyword names, aliases resolved; undefined for anything else (struct names are the checker's). */
export function typeFromName(name: string): PrimitiveType | undefined {
  return Object.hasOwn(BY_NAME, name) ? BY_NAME[name] : undefined;
}

/** Structural equality; structs are equal by name. */
export function typeEquals(a: Type, b: Type): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "array" && b.type === "array") return typeEquals(a.element, b.element);
  if (a.type === "struct" && b.type === "struct") return a.name === b.name;
  return true;
}

/** The type as written in messages: `vector`, `int[]`, `struct foo`. */
export function typeName(t: Type): string {
  switch (t.type) {
    case "array":
      return `${typeName(t.element)}[]`;
    case "struct":
      return `struct ${t.name}`;
    case "error":
      return "<error>";
    default:
      return t.type;
  }
}

export function isError(t: Type): boolean {
  return t.type === "error";
}

/** int or float. */
export function isScalar(t: Type): boolean {
  return t.type === "int" || t.type === "float";
}

/** Components of a vector type (2, 3, 4), 0 for anything else. */
export function vectorSize(t: Type): number {
  switch (t.type) {
    case "vector2":
      return 2;
    case "vector":
      return 3;
    case "vector4":
      return 4;
    default:
      return 0;
  }
}

/** Rows (= columns) of a matrix type (2, 3, 4), 0 for anything else. */
export function matrixSize(t: Type): number {
  switch (t.type) {
    case "matrix2":
      return 2;
    case "matrix3":
      return 3;
    case "matrix":
      return 4;
    default:
      return 0;
  }
}

/** Floats a vector or matrix holds (flat, row-major for matrices); 1 for int and float; 0 otherwise. */
export function componentCount(t: Type): number {
  if (isScalar(t)) return 1;
  const v = vectorSize(t);
  if (v > 0) return v;
  const m = matrixSize(t);
  return m * m;
}

/** A vector or matrix type: stored as a small array of floats at run time. */
export function isAggregate(t: Type): boolean {
  return vectorSize(t) > 0 || matrixSize(t) > 0;
}

export function vectorType(size: number): PrimitiveType {
  if (size === 2) return VECTOR2;
  if (size === 4) return VECTOR4;
  return VECTOR;
}

export function matrixType(size: number): PrimitiveType {
  if (size === 2) return MATRIX2;
  if (size === 3) return MATRIX3;
  return MATRIX;
}

/** An array type. */
export function isArrayType(t: Type): t is ArrayType {
  return t.type === "array";
}

/** Arrays, dicts and structs: values the generated code holds as mutable JS arrays, Maps and objects, copied when stored. */
export function isContainer(t: Type): boolean {
  return t.type === "array" || t.type === "dict" || t.type === "struct";
}

/** Types an array may hold: numbers, vectors, matrices, strings, dicts, structs (no arrays of arrays). */
export function isArrayElementType(t: Type): boolean {
  return isScalar(t) || isAggregate(t) || t.type === "string" || t.type === "dict" || t.type === "struct";
}

/** Types a dict may hold (SideFX `vex/dicts`). */
export function isDictValueType(t: Type): boolean {
  if (t.type === "array") {
    const e = t.element.type;
    return e === "int" || e === "float" || e === "string" || e === "dict";
  }
  return isScalar(t) || isAggregate(t) || t.type === "string" || t.type === "dict";
}
