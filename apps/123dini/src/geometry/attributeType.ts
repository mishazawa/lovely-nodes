// The attribute types of ADR 0003 and the number of values each stores per row.

/** The fixed-size float types, stored in a `Float32Array` of `size × rows` values. */
export type FloatAttributeType = "float" | "vector2" | "vector" | "vector4" | "matrix2" | "matrix3" | "matrix";

/** Every attribute type. `int` is stored in an `Int32Array`, `string` as indices into a table of unique strings. */
export type AttributeType = FloatAttributeType | "int" | "string";

/** All attribute types, in menu order. */
export const ATTRIBUTE_TYPES: readonly AttributeType[] = [
  "float",
  "vector2",
  "vector",
  "vector4",
  "matrix2",
  "matrix3",
  "matrix",
  "int",
  "string",
];

const SIZES: Readonly<Record<AttributeType, number>> = {
  float: 1,
  vector2: 2,
  vector: 3,
  vector4: 4,
  matrix2: 4,
  matrix3: 9,
  matrix: 16,
  int: 1,
  string: 1,
};

/** How many values one row of an attribute of this type holds. */
export function attributeSize(type: AttributeType): number {
  return SIZES[type];
}

/** Whether the type is stored as floats (`float` through `matrix`). */
export function isFloatAttributeType(type: AttributeType): type is FloatAttributeType {
  return type !== "int" && type !== "string";
}
