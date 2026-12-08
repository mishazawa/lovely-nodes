// Adding points to a geometry: a new geometry whose points table has more rows.
// Every point column is reallocated (its row count changes); vertices,
// primitives, detail and the topology arrays are shared with the input.
import type { Attribute } from "./attribute.js";
import type { ElementTable, Geometry } from "./geometry.js";

/**
 * A new geometry with one point added per `xyz` triple of `positions`, after the
 * existing points. A new point has that `P`, every other point attribute's
 * default, and is in no group. With no positions the input itself comes back.
 * Throws when `positions` is not whole triples: that is a programming error.
 */
export function appendPoints(geometry: Geometry, positions: ArrayLike<number>): Geometry {
  if (positions.length % 3 !== 0) throw new Error(`appendPoints: ${positions.length} numbers are not whole xyz triples`);
  const added = positions.length / 3;
  if (added === 0) return geometry;
  const oldCount = geometry.points.count;
  const count = oldCount + added;

  const attributes = new Map<string, Attribute>();
  for (const [name, attribute] of geometry.points.attributes) {
    const grown = grownAttribute(attribute, oldCount, count);
    if (name === "P" && grown.type === "vector") {
      for (let i = 0; i < positions.length; i++) grown.values[oldCount * 3 + i] = positions[i] as number;
    }
    attributes.set(name, grown);
  }
  const groups = new Map<string, Uint8Array>();
  for (const [name, membership] of geometry.points.groups) {
    const grown = new Uint8Array(count);
    grown.set(membership);
    groups.set(name, grown);
  }
  const points: ElementTable = { count, attributes, groups };
  return { ...geometry, points };
}

/** A copy of `attribute` with `count` rows: the first `oldCount` as they were, the rest its default. */
function grownAttribute(attribute: Attribute, oldCount: number, count: number): Attribute {
  if (attribute.type === "string") {
    let defaultIndex = attribute.strings.indexOf(attribute.default);
    let strings = attribute.strings;
    if (defaultIndex < 0) {
      defaultIndex = strings.length;
      strings = [...strings, attribute.default];
    }
    const indices = new Int32Array(count);
    indices.set(attribute.indices);
    indices.fill(defaultIndex, oldCount);
    return { ...attribute, indices, strings };
  }
  if (attribute.type === "int") {
    const values = new Int32Array(count);
    values.set(attribute.values);
    values.fill(attribute.default, oldCount);
    return { ...attribute, values };
  }
  const size = attribute.size;
  const values = new Float32Array(count * size);
  values.set(attribute.values);
  for (let row = oldCount; row < count; row++) {
    for (let c = 0; c < size; c++) values[row * size + c] = attribute.default[c] as number;
  }
  return { ...attribute, values };
}
