// The geometry: four tables (points, vertices, primitives, detail) plus the topology
// that ties vertices to points and primitives to vertices. See docs/ARCHITECTURE.md,
// "Data model: geometry". Immutable by convention: change it with `withAttribute`,
// `withGroup` or by building a new one; never write into its columns.
import { createAttribute, type Attribute, type FloatAttribute } from "./attribute.js";
import type { ElementClass, GroupClass } from "./elementClass.js";

/**
 * Attributes and groups are kept in `ReadonlyMap`s rather than records: a Map keeps
 * insertion order (the spreadsheet's column order), accepts any name ("constructor",
 * "__proto__") without prototype surprises, and `new Map(old).set(name, column)`
 * makes a new table that shares every untouched column object with the old one.
 */
export type AttributeMap = ReadonlyMap<string, Attribute>;

/** A group: one 0/1 byte per row of its table. */
export type GroupMap = ReadonlyMap<string, Uint8Array>;

/**
 * Edge groups (ADR 0015): per name, the edges in it as pairs of point numbers,
 * flattened `a0 b0 a1 b1 …`, each with a < b, sorted and without repeats. As in
 * Houdini an edge group is a set of point pairs, not tied to primitives; a pair is an
 * edge of the geometry only while some primitive joins its points.
 */
export type EdgeGroupMap = ReadonlyMap<string, Int32Array>;

/** The points, vertices or primitives table. */
export type ElementTable = {
  readonly count: number;
  readonly attributes: AttributeMap;
  readonly groups: GroupMap;
};

/** The detail table: exactly one row, no groups. */
export type DetailTable = {
  readonly count: 1;
  readonly attributes: AttributeMap;
};

export type Geometry = {
  /** Always holds `P`, a `vector` attribute. */
  readonly points: ElementTable;
  readonly vertices: ElementTable;
  readonly primitives: ElementTable;
  readonly detail: DetailTable;
  /** Per vertex, the point it refers to. Length = vertices.count. */
  readonly vertexPoint: Int32Array;
  /** CSR offsets: primitive i owns vertices primStart[i] .. primStart[i+1]-1. Length = primitives.count + 1. */
  readonly primStart: Int32Array;
  /**
   * Per primitive, 1 for a closed polygon, 0 for an open polyline (ADR 0014). Topology,
   * not an attribute: no snippet `@` reaches it. Length = primitives.count.
   */
  readonly primClosed: Uint8Array;
  /** Edge groups, by name (ADR 0015). Operations that renumber points remap them. */
  readonly edgeGroups: EdgeGroupMap;
};

/** A geometry with no elements: `P` with zero rows, one detail row, no primitives. */
export function emptyGeometry(): Geometry {
  return {
    points: { count: 0, attributes: new Map([["P", createAttribute("vector", 0)]]), groups: new Map() },
    vertices: { count: 0, attributes: new Map(), groups: new Map() },
    primitives: { count: 0, attributes: new Map(), groups: new Map() },
    detail: { count: 1, attributes: new Map() },
    vertexPoint: new Int32Array(0),
    primStart: new Int32Array(1),
    primClosed: new Uint8Array(0),
    edgeGroups: new Map(),
  };
}

/** `count` closed polygons' worth of `primClosed`: every entry 1. */
export function allClosed(count: number): Uint8Array {
  return new Uint8Array(count).fill(1);
}

/** The number of rows of one table (1 for detail). */
export function elementCount(geometry: Geometry, elementClass: ElementClass): number {
  return tableOf(geometry, elementClass).count;
}

/** The table of one element class. */
export function tableOf(geometry: Geometry, elementClass: ElementClass): ElementTable | DetailTable {
  switch (elementClass) {
    case "point":
      return geometry.points;
    case "vertex":
      return geometry.vertices;
    case "primitive":
      return geometry.primitives;
    case "detail":
      return geometry.detail;
  }
}

/** The group-holding table of one element class. */
export function groupTableOf(geometry: Geometry, groupClass: GroupClass): ElementTable {
  switch (groupClass) {
    case "point":
      return geometry.points;
    case "vertex":
      return geometry.vertices;
    case "primitive":
      return geometry.primitives;
  }
}

/** The attribute `name` on one table, or undefined. */
export function getAttribute(geometry: Geometry, elementClass: ElementClass, name: string): Attribute | undefined {
  return tableOf(geometry, elementClass).attributes.get(name);
}

/** The group `name` on one table, or undefined. */
export function getGroup(geometry: Geometry, groupClass: GroupClass, name: string): Uint8Array | undefined {
  return groupTableOf(geometry, groupClass).groups.get(name);
}

/** The point positions. Throws if `P` is missing or not a vector: the geometry is broken. */
export function positions(geometry: Geometry): FloatAttribute {
  const p = geometry.points.attributes.get("P");
  if (p === undefined || p.type !== "vector") throw new Error("geometry has no vector attribute P");
  return p;
}
