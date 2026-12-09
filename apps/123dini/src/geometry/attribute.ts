// An attribute: a named, typed column on one table (ADR 0003). The name is the key
// it is stored under in its table; the column itself is plain data.
import { attributeSize, type AttributeType, type FloatAttributeType } from "./attributeType.js";
import { createStringInterner } from "./stringTable.js";

/** A float-family column: `size` floats per row, interleaved (`xyz xyz …`), row-major for matrices. */
export type FloatAttribute = {
  readonly type: FloatAttributeType;
  readonly size: number;
  readonly values: Float32Array;
  /** The value of a new row, `size` numbers. */
  readonly default: readonly number[];
};

/** An `int` column, one value per row. */
export type IntAttribute = {
  readonly type: "int";
  readonly size: 1;
  readonly values: Int32Array;
  readonly default: number;
};

/** A `string` column: per row an index into `strings`, the attribute's table of unique strings. */
export type StringAttribute = {
  readonly type: "string";
  readonly size: 1;
  readonly indices: Int32Array;
  readonly strings: readonly string[];
  readonly default: string;
};

export type Attribute = FloatAttribute | IntAttribute | StringAttribute;

/** One row's value: `number[]` for the float family (also `float`), `number` for int, `string` for string. */
export type AttributeValue = readonly number[] | number | string;

/** The number of rows a column holds. */
export function attributeRowCount(attribute: Attribute): number {
  if (attribute.type === "string") return attribute.indices.length;
  return attribute.values.length / attribute.size;
}

/** The default of a type when none is given: zeros, 0 or "". */
export function typeDefault(type: AttributeType): AttributeValue {
  if (type === "int") return 0;
  if (type === "string") return "";
  return new Array<number>(attributeSize(type)).fill(0);
}

/**
 * A new column of `rows` rows of `type`, every row set to `fallback` (the type's
 * default when omitted). A string column's table is `[fallback]`, so every row is index 0.
 * Throws when `fallback` does not fit the type: that is a programming error.
 */
export function createAttribute(type: FloatAttributeType, rows: number, fallback?: readonly number[]): FloatAttribute;
export function createAttribute(type: "int", rows: number, fallback?: number): IntAttribute;
export function createAttribute(type: "string", rows: number, fallback?: string): StringAttribute;
export function createAttribute(type: AttributeType, rows: number, fallback?: AttributeValue): Attribute;
export function createAttribute(type: AttributeType, rows: number, fallback?: AttributeValue): Attribute {
  const value = fallback ?? typeDefault(type);
  if (type === "int") {
    const defaultInt = expectInt(type, value);
    const values = new Int32Array(rows);
    if (defaultInt !== 0) values.fill(defaultInt);
    return { type, size: 1, values, default: defaultInt };
  }
  if (type === "string") {
    if (typeof value !== "string") throw new Error(`createAttribute: a string attribute needs a string default`);
    return { type, size: 1, indices: new Int32Array(rows), strings: [value], default: value };
  }
  const size = attributeSize(type);
  const defaultFloats = expectFloats(type, value);
  const values = new Float32Array(size * rows);
  for (let row = 0; row < rows; row++) {
    for (let c = 0; c < size; c++) values[row * size + c] = defaultFloats[c] as number;
  }
  return { type, size, values, default: [...defaultFloats] };
}

/**
 * A new column of `type` holding `rows`, one value per row. A float-family row is a
 * `number[]` of the type's size (or a plain number for `float`).
 */
export function attributeFromRows(
  type: AttributeType,
  rows: readonly AttributeValue[],
  fallback?: AttributeValue,
): Attribute {
  if (type === "string") {
    const defaultString = fallback ?? "";
    if (typeof defaultString !== "string") throw new Error(`attributeFromRows: a string attribute needs a string default`);
    const interner = createStringInterner();
    const indices = new Int32Array(rows.length);
    for (let row = 0; row < rows.length; row++) {
      const value = rows[row];
      if (typeof value !== "string") throw new Error(`attributeFromRows: row ${row} of a string attribute is not a string`);
      indices[row] = interner.intern(value);
    }
    return { type, size: 1, indices, strings: interner.strings(), default: defaultString };
  }
  const attribute = createAttribute(type, rows.length, fallback);
  for (let row = 0; row < rows.length; row++) writeAttributeRow(attribute, row, rows[row] as AttributeValue);
  return attribute;
}

/** One row's value as a new `number[]` (float family), `number` (int) or `string` (string). */
export function readAttributeRow(attribute: FloatAttribute, row: number): number[];
export function readAttributeRow(attribute: IntAttribute, row: number): number;
export function readAttributeRow(attribute: StringAttribute, row: number): string;
export function readAttributeRow(attribute: Attribute, row: number): number[] | number | string;
export function readAttributeRow(attribute: Attribute, row: number): number[] | number | string {
  if (attribute.type === "int") return attribute.values[row] ?? attribute.default;
  if (attribute.type === "string") {
    const index = attribute.indices[row];
    return index === undefined ? attribute.default : (attribute.strings[index] ?? attribute.default);
  }
  const size = attribute.size;
  const result = new Array<number>(size);
  for (let c = 0; c < size; c++) result[c] = attribute.values[row * size + c] as number;
  return result;
}

/**
 * Writes one row of a float or int column in place. Only for a column the caller
 * has just allocated and not yet put in a geometry: geometry is immutable.
 * String columns are built with `attributeFromRows` or a `StringInterner`.
 */
export function writeAttributeRow(attribute: FloatAttribute | IntAttribute, row: number, value: AttributeValue): void;
export function writeAttributeRow(attribute: Attribute, row: number, value: AttributeValue): void;
export function writeAttributeRow(attribute: Attribute, row: number, value: AttributeValue): void {
  if (attribute.type === "string") throw new Error(`writeAttributeRow: string columns are built with attributeFromRows`);
  if (attribute.type === "int") {
    attribute.values[row] = expectInt(attribute.type, value);
    return;
  }
  const floats = expectFloats(attribute.type, value);
  const size = attribute.size;
  for (let c = 0; c < size; c++) attribute.values[row * size + c] = floats[c] as number;
}

function expectInt(type: AttributeType, value: AttributeValue): number {
  if (typeof value !== "number") throw new Error(`a ${type} value must be a number`);
  return value | 0;
}

function expectFloats(type: FloatAttributeType, value: AttributeValue): readonly number[] {
  const size = attributeSize(type);
  if (typeof value === "number" && size === 1) return [value];
  if (typeof value === "string" || typeof value === "number" || value.length !== size) {
    throw new Error(`a ${type} value must be ${size} numbers`);
  }
  return value;
}
