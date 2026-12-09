// Several geometries into one, in order: the points, vertices and primitives of the
// first, then of the second, and so on. Attributes and groups are the union of
// everyone's; an element that came from a geometry without one gets the attribute's
// default or is out of the group. The detail takes each attribute from the first
// geometry that has it.
import { createAttribute, type Attribute } from "./attribute.js";
import { mergeEdgeGroups } from "./edges.js";
import { emptyGeometry, type AttributeMap, type ElementTable, type Geometry, type GroupMap } from "./geometry.js";
import { createStringInterner } from "./stringTable.js";

export type MergeResult = {
  readonly geometry: Geometry;
  /** Attributes found with different types in different geometries: `point attribute Cd is vector in input 1, float in input 2`. */
  readonly conflicts: readonly string[];
};

/** One geometry holding all of `geometries`. None: an empty geometry. One: that geometry itself. */
export function mergeGeometries(geometries: readonly Geometry[]): MergeResult {
  if (geometries.length === 0) return { geometry: emptyGeometry(), conflicts: [] };
  if (geometries.length === 1) return { geometry: geometries[0] as Geometry, conflicts: [] };
  const conflicts: string[] = [];

  let pointCount = 0;
  let vertexCount = 0;
  let primCount = 0;
  for (const geometry of geometries) {
    pointCount += geometry.points.count;
    vertexCount += geometry.vertices.count;
    primCount += geometry.primitives.count;
  }

  const vertexPoint = new Int32Array(vertexCount);
  const primStart = new Int32Array(primCount + 1);
  const primClosed = new Uint8Array(primCount);
  let pointBase = 0;
  const pointOffsets: number[] = [];
  let vertexBase = 0;
  let primBase = 0;
  for (const geometry of geometries) {
    pointOffsets.push(pointBase);
    for (let v = 0; v < geometry.vertices.count; v++) vertexPoint[vertexBase + v] = (geometry.vertexPoint[v] as number) + pointBase;
    for (let prim = 1; prim <= geometry.primitives.count; prim++) {
      primStart[primBase + prim] = (geometry.primStart[prim] as number) + vertexBase;
    }
    primClosed.set(geometry.primClosed, primBase);
    pointBase += geometry.points.count;
    vertexBase += geometry.vertices.count;
    primBase += geometry.primitives.count;
  }

  return {
    geometry: {
      points: mergeTables(geometries.map((g) => g.points), pointCount, "point", conflicts),
      vertices: mergeTables(geometries.map((g) => g.vertices), vertexCount, "vertex", conflicts),
      primitives: mergeTables(geometries.map((g) => g.primitives), primCount, "primitive", conflicts),
      detail: { count: 1, attributes: mergeDetail(geometries) },
      vertexPoint,
      primStart,
      primClosed,
      edgeGroups: mergeEdgeGroups(geometries.map((g, i) => ({ groups: g.edgeGroups, offset: pointOffsets[i] as number }))),
    },
    conflicts,
  };
}

function mergeTables(tables: readonly ElementTable[], count: number, label: string, conflicts: string[]): ElementTable {
  const attributes = new Map<string, Attribute>();
  for (const table of tables) {
    for (const [name, attribute] of table.attributes) {
      if (attributes.has(name)) continue;
      attributes.set(name, mergeAttribute(tables, name, attribute, count, label, conflicts));
    }
  }
  const groups = new Map<string, Uint8Array>();
  for (const table of tables) {
    for (const name of table.groups.keys()) {
      if (!groups.has(name)) groups.set(name, mergeGroup(tables, name, count));
    }
  }
  return { count, attributes: attributes as AttributeMap, groups: groups as GroupMap };
}

/** One column of `count` rows: each table's rows of `name` where it has it with the type of `first`, else the default. */
function mergeAttribute(
  tables: readonly ElementTable[],
  name: string,
  first: Attribute,
  count: number,
  label: string,
  conflicts: string[],
): Attribute {
  const result = createAttribute(first.type, count, first.default);
  const interner = result.type === "string" ? createStringInterner(result.strings) : undefined;
  let base = 0;
  for (let input = 0; input < tables.length; input++) {
    const table = tables[input] as ElementTable;
    const source = table.attributes.get(name);
    if (source !== undefined && source.type !== first.type) {
      conflicts.push(`${label} attribute ${name} is ${first.type} in an earlier input, ${source.type} in input ${input + 1}`);
    } else if (source !== undefined) {
      if (result.type === "string" && source.type === "string" && interner !== undefined) {
        for (let row = 0; row < table.count; row++) {
          result.indices[base + row] = interner.intern(source.strings[source.indices[row] as number] as string);
        }
      } else if (result.type !== "string" && source.type !== "string") {
        result.values.set(source.values, base * result.size);
      }
    }
    base += table.count;
  }
  if (result.type === "string" && interner !== undefined) return { ...result, strings: interner.strings() };
  return result;
}

function mergeGroup(tables: readonly ElementTable[], name: string, count: number): Uint8Array {
  const result = new Uint8Array(count);
  let base = 0;
  for (const table of tables) {
    const membership = table.groups.get(name);
    if (membership !== undefined) result.set(membership, base);
    base += table.count;
  }
  return result;
}

function mergeDetail(geometries: readonly Geometry[]): AttributeMap {
  const attributes = new Map<string, Attribute>();
  for (const geometry of geometries) {
    for (const [name, attribute] of geometry.detail.attributes) {
      if (!attributes.has(name)) attributes.set(name, attribute);
    }
  }
  return attributes;
}
