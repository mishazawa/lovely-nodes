// Applying a run's edit queue (runtime-edits.ts) to its result, after the last
// element and after the `@` writes. The order is fixed (ADR 0005):
// 1. added points (new ones and copies), then added primitives and vertices;
// 2. attribute sets (`set*attrib`), in the order they were queued;
// 3. group sets (`set*group`), in the order they were queued;
// 4. removals, which renumber what remains.
// So a set reaches an element added in the same run, a set wins over an `@`
// write of the same value, a later set wins over an earlier one (modes other
// than "set" build on the value before them), and a removal wins over all.
// Numbers that do not name an element at that point are skipped. Never throws.
import {
  appendPoints,
  appendPrimitives,
  attributeSize,
  createAttribute,
  createStringInterner,
  isFloatAttributeType,
  removeElements,
  withAttribute,
  withGroup,
  type Attribute,
  type AttributeType,
  type ElementClass,
  type Geometry,
  type GroupClass,
  type StringInterner,
} from "../geometry/index.js";
import { hasEdits, type AttributeSet, type GeometryEdits, type GroupSet } from "./runtime-edits.js";

export function applyEdits(geometry: Geometry, edits: GeometryEdits): Geometry {
  if (!hasEdits(edits)) return geometry;
  let result = appendPoints(geometry, edits.addedPoints, edits.pointSources);
  const closed = edits.addedPrims.map((type) => (type === "polyline" ? 0 : 1));
  result = appendPrimitives(result, edits.addedPrims.length, edits.vertexPrims, edits.vertexPoints, closed);
  result = applyAttributeSets(result, edits.attributeSets);
  result = applyGroupSets(result, edits.groupSets);
  return applyRemovals(result, edits);
}

/** The row an edit names, or -1 when there is no such element. */
function rowOf(geometry: Geometry, elementClass: ElementClass, element: number, vertex: number): number {
  if (elementClass === "detail") return 0;
  if (elementClass === "vertex" && element !== -1) {
    if (!isIndex(element, geometry.primitives.count)) return -1;
    const start = geometry.primStart[element] as number;
    const count = (geometry.primStart[element + 1] as number) - start;
    return isIndex(vertex, count) ? start + vertex : -1;
  }
  const row = elementClass === "vertex" ? vertex : element;
  return isIndex(row, tableCount(geometry, elementClass)) ? row : -1;
}

function tableCount(geometry: Geometry, elementClass: ElementClass): number {
  switch (elementClass) {
    case "point":
      return geometry.points.count;
    case "vertex":
      return geometry.vertices.count;
    case "primitive":
      return geometry.primitives.count;
    case "detail":
      return 1;
  }
}

function isIndex(n: number, count: number): boolean {
  return Number.isInteger(n) && n >= 0 && n < count;
}

/** A column being written: a copy of the geometry's, or a new one. */
type WorkColumn =
  | { readonly type: "number"; readonly attribute: Attribute; readonly values: Float32Array | Int32Array; readonly size: number; readonly isInt: boolean }
  | { readonly type: "string"; readonly attribute: Attribute & { type: "string" }; readonly indices: Int32Array; readonly interner: StringInterner };

function attributesOf(geometry: Geometry, elementClass: ElementClass): ReadonlyMap<string, Attribute> {
  switch (elementClass) {
    case "point":
      return geometry.points.attributes;
    case "vertex":
      return geometry.vertices.attributes;
    case "primitive":
      return geometry.primitives.attributes;
    case "detail":
      return geometry.detail.attributes;
  }
}

/**
 * A missing attribute is created with the value's type, every row the type's
 * zero. A value of another type than the attribute converts between numeric
 * types (a scalar takes the first component, a vector or matrix the shared
 * components and zeros for the rest); a string and a number do not convert, and
 * that set is skipped. Modes: "set", "add", "min", "max", "mult", per component
 * (a matrix "mult" too); strings only "set". An unknown mode sets.
 * // houdini-check: the conversions, component-wise matrix "mult", unknown modes.
 */
function applyAttributeSets(geometry: Geometry, sets: readonly AttributeSet[]): Geometry {
  if (sets.length === 0) return geometry;
  const columns = new Map<string, { elementClass: ElementClass; name: string; column: WorkColumn }>();
  for (const set of sets) {
    const row = rowOf(geometry, set.elementClass, set.element, set.vertex);
    if (row < 0) continue;
    const key = `${set.elementClass}\u0000${set.name}`;
    let work = columns.get(key);
    if (work === undefined) {
      const column = workColumn(attributesOf(geometry, set.elementClass).get(set.name), set.tag, tableCount(geometry, set.elementClass));
      if (column === undefined) continue;
      work = { elementClass: set.elementClass, name: set.name, column };
      columns.set(key, work);
    }
    writeValue(work.column, row, set.value, set.mode);
  }
  let result = geometry;
  for (const { elementClass, name, column } of columns.values()) {
    if (elementClass === "point" && name === "P" && column.attribute.type !== "vector") continue;
    result = withAttribute(result, elementClass, name, finishColumn(column));
  }
  return result;
}

function workColumn(existing: Attribute | undefined, tag: string, rows: number): WorkColumn | undefined {
  const attribute = existing ?? createAttribute(tag as AttributeType, rows);
  if (attribute.type === "string") {
    return { type: "string", attribute, indices: attribute.indices.slice(), interner: createStringInterner(attribute.strings) };
  }
  if (!isFloatAttributeType(attribute.type) && attribute.type !== "int") return undefined;
  return {
    type: "number",
    attribute,
    values: attribute.values.slice(),
    size: attribute.type === "int" ? 1 : attributeSize(attribute.type),
    isInt: attribute.type === "int",
  };
}

function writeValue(column: WorkColumn, row: number, value: number | readonly number[] | string, mode: string): void {
  if (column.type === "string") {
    if (typeof value === "string") column.indices[row] = column.interner.intern(value);
    return;
  }
  if (typeof value === "string") return;
  const components = typeof value === "number" ? [value] : value;
  const { values, size } = column;
  for (let c = 0; c < size; c++) {
    const incoming = components[c] ?? 0;
    const old = values[row * size + c] as number;
    const next = combine(old, incoming, mode);
    values[row * size + c] = column.isInt ? Math.trunc(next) | 0 : next;
  }
}

function combine(old: number, incoming: number, mode: string): number {
  switch (mode) {
    case "add":
      return old + incoming;
    case "min":
      return Math.min(old, incoming);
    case "max":
      return Math.max(old, incoming);
    case "mult":
      return old * incoming;
    default:
      return incoming;
  }
}

function finishColumn(column: WorkColumn): Attribute {
  if (column.type === "string") return { ...column.attribute, indices: column.indices, strings: column.interner.strings() };
  return { ...column.attribute, values: column.values } as Attribute;
}

/** A missing group is created with no member. Mode "set" sets membership to `value != 0`; "toggle" flips it when `value != 0`. */
function applyGroupSets(geometry: Geometry, sets: readonly GroupSet[]): Geometry {
  if (sets.length === 0) return geometry;
  const groups = new Map<string, { groupClass: GroupClass; name: string; membership: Uint8Array }>();
  for (const set of sets) {
    const row = rowOf(geometry, set.groupClass, set.element, set.vertex);
    if (row < 0) continue;
    const key = `${set.groupClass}\u0000${set.name}`;
    let work = groups.get(key);
    if (work === undefined) {
      const existing = groupsOf(geometry, set.groupClass).get(set.name);
      const membership = existing === undefined ? new Uint8Array(tableCount(geometry, set.groupClass)) : existing.slice();
      work = { groupClass: set.groupClass, name: set.name, membership };
      groups.set(key, work);
    }
    const member = set.value !== 0;
    if (set.mode === "toggle") {
      if (member) work.membership[row] = work.membership[row] === 1 ? 0 : 1;
    } else {
      work.membership[row] = member ? 1 : 0;
    }
  }
  let result = geometry;
  for (const { groupClass, name, membership } of groups.values()) result = withGroup(result, groupClass, name, membership);
  return result;
}

function groupsOf(geometry: Geometry, groupClass: GroupClass): ReadonlyMap<string, Uint8Array> {
  return groupClass === "point" ? geometry.points.groups : groupClass === "vertex" ? geometry.vertices.groups : geometry.primitives.groups;
}

/**
 * Removals, all at once on the geometry after the adds and sets:
 * - a removed point takes its vertices; with `and_prims` a primitive that lost a
 *   vertex to it and has fewer than 3 left goes too;
 * - a removed primitive takes its vertices; with `andpoints` its points that no
 *   remaining vertex uses go too;
 * - a removed vertex leaves its primitive in place.
 */
function applyRemovals(geometry: Geometry, edits: GeometryEdits): Geometry {
  if (edits.removedPoints.size === 0 && edits.removedPrims.size === 0 && edits.removedVertices.size === 0) return geometry;
  const { vertexPoint, primStart } = geometry;
  const pointCount = geometry.points.count;
  const primCount = geometry.primitives.count;
  const vertexCount = geometry.vertices.count;

  const points = new Uint8Array(pointCount);
  const pointTakesPrims = new Uint8Array(pointCount);
  for (const [point, andPrims] of edits.removedPoints) {
    if (!isIndex(point, pointCount)) continue;
    points[point] = 1;
    if (andPrims) pointTakesPrims[point] = 1;
  }
  const prims = new Uint8Array(primCount);
  for (const prim of edits.removedPrims.keys()) if (isIndex(prim, primCount)) prims[prim] = 1;
  const vertices = new Uint8Array(vertexCount);
  for (const vertex of edits.removedVertices) if (isIndex(vertex, vertexCount)) vertices[vertex] = 1;

  // Primitives left degenerate by an `and_prims` point removal.
  for (let prim = 0; prim < primCount; prim++) {
    if (prims[prim] === 1) continue;
    let left = 0;
    let lostToPoint = false;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      const point = vertexPoint[v] as number;
      if (pointTakesPrims[point] === 1) lostToPoint = true;
      if (points[point] === 0 && vertices[v] === 0) left++;
    }
    if (lostToPoint && left < 3) prims[prim] = 1;
  }

  // Points of `andpoints` primitives that no remaining vertex uses.
  const used = new Uint8Array(pointCount);
  for (let prim = 0; prim < primCount; prim++) {
    if (prims[prim] === 1) continue;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      if (vertices[v] === 0) used[vertexPoint[v] as number] = 1;
    }
  }
  for (const [prim, andPoints] of edits.removedPrims) {
    if (!andPoints || !isIndex(prim, primCount)) continue;
    for (let v = primStart[prim] as number; v < (primStart[prim + 1] as number); v++) {
      const point = vertexPoint[v] as number;
      if (used[point] === 0) points[point] = 1;
    }
  }
  return removeElements(geometry, { points, primitives: prims, vertices });
}
