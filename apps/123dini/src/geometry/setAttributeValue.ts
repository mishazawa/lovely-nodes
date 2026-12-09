// Attribute Create's edit: one value written to some rows of an attribute, the
// attribute made first when it is missing or of another type. Pure: a new geometry
// sharing every other column.
import { attributeRowCount, createAttribute, type Attribute, type AttributeValue } from "./attribute.js";
import { attributeSize, type AttributeType } from "./attributeType.js";
import type { ElementClass } from "./elementClass.js";
import { elementCount, getAttribute, type Geometry } from "./geometry.js";
import { createStringInterner } from "./stringTable.js";
import { withAttribute } from "./withAttribute.js";

/**
 * `value` written to the rows of `name` on `elementClass` where `rows` is 1 (every
 * row when undefined). An attribute of the same type keeps its other rows; a missing
 * one, or one of another type, is replaced by a new column whose other rows hold
 * `fallback` (the type's zero when omitted), which is also its default.
 */
export function setAttributeValue(
  geometry: Geometry,
  elementClass: ElementClass,
  name: string,
  type: AttributeType,
  value: AttributeValue,
  rows?: Uint8Array,
  fallback?: AttributeValue,
): Geometry {
  const count = elementCount(geometry, elementClass);
  const existing = getAttribute(geometry, elementClass, name);
  const kept = existing !== undefined && existing.type === type && attributeRowCount(existing) === count ? existing : createAttribute(type, count, fallback);
  const selected = (row: number) => rows === undefined || rows[row] === 1;
  return withAttribute(geometry, elementClass, name, written(kept, count, value, selected));
}

function written(attribute: Attribute, count: number, value: AttributeValue, selected: (row: number) => boolean): Attribute {
  if (attribute.type === "string") {
    const interner = createStringInterner(attribute.strings);
    const index = interner.intern(String(value));
    const indices = Int32Array.from(attribute.indices);
    for (let row = 0; row < count; row++) if (selected(row)) indices[row] = index;
    return { ...attribute, indices, strings: interner.strings() };
  }
  if (attribute.type === "int") {
    const number = Math.trunc(typeof value === "number" ? value : Number(Array.isArray(value) ? value[0] : value) || 0);
    const values = Int32Array.from(attribute.values);
    for (let row = 0; row < count; row++) if (selected(row)) values[row] = number;
    return { ...attribute, values };
  }
  const size = attributeSize(attribute.type);
  const numbers = typeof value === "number" ? [value] : Array.isArray(value) ? value : [];
  const values = Float32Array.from(attribute.values);
  for (let row = 0; row < count; row++) {
    if (!selected(row)) continue;
    for (let c = 0; c < size; c++) values[row * size + c] = numbers[c] ?? 0;
  }
  return { ...attribute, values };
}
