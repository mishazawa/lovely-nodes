// Pure edits of a geometry's attribute and group maps: a new geometry that shares
// every table, column and topology array it does not change.
import { attributeRowCount, type Attribute } from "./attribute.js";
import type { ElementClass, GroupClass } from "./elementClass.js";
import { elementCount, type DetailTable, type ElementTable, type Geometry } from "./geometry.js";

/**
 * A new geometry with `attribute` stored as `name` on `elementClass`, replacing any
 * attribute of that name. Throws when its row count does not match the table, or
 * when it would make `P` anything but a vector.
 */
export function withAttribute(
  geometry: Geometry,
  elementClass: ElementClass,
  name: string,
  attribute: Attribute,
): Geometry {
  const rows = attributeRowCount(attribute);
  const count = elementCount(geometry, elementClass);
  if (rows !== count) {
    throw new Error(`withAttribute: ${name} has ${rows} rows, the ${elementClass} table has ${count}`);
  }
  if (elementClass === "point" && name === "P" && attribute.type !== "vector") {
    throw new Error("withAttribute: P must be a vector attribute");
  }
  if (elementClass === "detail") {
    const detail: DetailTable = { ...geometry.detail, attributes: new Map(geometry.detail.attributes).set(name, attribute) };
    return { ...geometry, detail };
  }
  return replaceTable(geometry, elementClass, (table) => ({
    ...table,
    attributes: new Map(table.attributes).set(name, attribute),
  }));
}

/** A new geometry without the attribute `name` on `elementClass`. `P` cannot be removed. */
export function withoutAttribute(geometry: Geometry, elementClass: ElementClass, name: string): Geometry {
  if (elementClass === "point" && name === "P") throw new Error("withoutAttribute: P cannot be removed");
  if (elementClass === "detail") {
    if (!geometry.detail.attributes.has(name)) return geometry;
    const attributes = new Map(geometry.detail.attributes);
    attributes.delete(name);
    return { ...geometry, detail: { ...geometry.detail, attributes } };
  }
  return replaceTable(geometry, elementClass, (table) => {
    if (!table.attributes.has(name)) return table;
    const attributes = new Map(table.attributes);
    attributes.delete(name);
    return { ...table, attributes };
  });
}

/** A new geometry with the group `name` on `groupClass` set to `membership` (one 0/1 byte per row). */
export function withGroup(geometry: Geometry, groupClass: GroupClass, name: string, membership: Uint8Array): Geometry {
  const count = elementCount(geometry, groupClass);
  if (membership.length !== count) {
    throw new Error(`withGroup: ${name} has ${membership.length} rows, the ${groupClass} table has ${count}`);
  }
  return replaceTable(geometry, groupClass, (table) => ({ ...table, groups: new Map(table.groups).set(name, membership) }));
}

function replaceTable(
  geometry: Geometry,
  groupClass: GroupClass,
  change: (table: ElementTable) => ElementTable,
): Geometry {
  switch (groupClass) {
    case "point":
      return { ...geometry, points: change(geometry.points) };
    case "vertex":
      return { ...geometry, vertices: change(geometry.vertices) };
    case "primitive":
      return { ...geometry, primitives: change(geometry.primitives) };
  }
}
