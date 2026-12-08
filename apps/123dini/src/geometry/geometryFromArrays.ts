// Builds a geometry from plain arrays: for tests, fixtures and small generated shapes.
import { attributeFromRows, type Attribute, type AttributeValue } from "./attribute.js";
import type { AttributeType } from "./attributeType.js";
import type { GroupClass } from "./elementClass.js";
import { normalizePairs } from "./edges.js";
import { allClosed, type AttributeMap, type Geometry, type GroupMap } from "./geometry.js";

/** One attribute given row by row: `values` has one entry per row of its table. */
export type AttributeInput = {
  readonly type: AttributeType;
  readonly values: readonly AttributeValue[];
  readonly default?: AttributeValue;
};

/** Groups given as the element indices that belong to them. */
export type GroupsInput = Partial<Record<GroupClass, Readonly<Record<string, readonly number[]>>>>;

export type GeometryArrays = {
  /** One `[x, y, z]` per point. */
  readonly points: readonly (readonly number[])[];
  /** One list of point indices per polygon, in winding order. Each corner becomes a vertex. */
  readonly polygons?: readonly (readonly number[])[];
  /** Indices into `polygons` of the ones that are open polylines (ADR 0014); the rest are closed. */
  readonly open?: readonly number[];
  /** Edge groups by name: point pairs, flattened `a0 b0 a1 b1 …` (ADR 0015). */
  readonly edgeGroups?: Readonly<Record<string, readonly number[]>>;
  readonly pointAttributes?: Readonly<Record<string, AttributeInput>>;
  /** One value per vertex, vertices numbered polygon by polygon, corner by corner. */
  readonly vertexAttributes?: Readonly<Record<string, AttributeInput>>;
  readonly primitiveAttributes?: Readonly<Record<string, AttributeInput>>;
  /** One value each (the detail has one row). */
  readonly detailAttributes?: Readonly<Record<string, AttributeInput>>;
  readonly groups?: GroupsInput;
};

/**
 * A new geometry from plain arrays. Throws on input that breaks the invariants
 * (a point index out of range, a wrong number of attribute rows, `P` given as an
 * attribute): this is a builder for code, not for user data.
 */
export function geometryFromArrays(arrays: GeometryArrays): Geometry {
  const polygons = arrays.polygons ?? [];
  const pointCount = arrays.points.length;

  const primStart = new Int32Array(polygons.length + 1);
  let vertexCount = 0;
  for (let prim = 0; prim < polygons.length; prim++) {
    vertexCount += (polygons[prim] as readonly number[]).length;
    primStart[prim + 1] = vertexCount;
  }
  const vertexPoint = new Int32Array(vertexCount);
  let vertex = 0;
  for (let prim = 0; prim < polygons.length; prim++) {
    const corners = polygons[prim] as readonly number[];
    for (let corner = 0; corner < corners.length; corner++) {
      const point = corners[corner] as number;
      if (!Number.isInteger(point) || point < 0 || point >= pointCount) {
        throw new Error(`geometryFromArrays: polygon ${prim} refers to point ${point}, there are ${pointCount}`);
      }
      vertexPoint[vertex++] = point;
    }
  }

  const primClosed = allClosed(polygons.length);
  for (const prim of arrays.open ?? []) {
    if (!Number.isInteger(prim) || prim < 0 || prim >= polygons.length) {
      throw new Error(`geometryFromArrays: open names polygon ${prim}, there are ${polygons.length}`);
    }
    primClosed[prim] = 0;
  }

  if (arrays.pointAttributes?.["P"] !== undefined) {
    throw new Error("geometryFromArrays: P comes from `points`, not from pointAttributes");
  }
  const position = attributeFromRows("vector", arrays.points);
  const pointAttributes = new Map<string, Attribute>([["P", position]]);
  addAttributes(pointAttributes, arrays.pointAttributes, pointCount, "point");

  return {
    points: { count: pointCount, attributes: pointAttributes, groups: groupsFor(arrays.groups?.point, pointCount, "point") },
    vertices: {
      count: vertexCount,
      attributes: addAttributes(new Map(), arrays.vertexAttributes, vertexCount, "vertex"),
      groups: groupsFor(arrays.groups?.vertex, vertexCount, "vertex"),
    },
    primitives: {
      count: polygons.length,
      attributes: addAttributes(new Map(), arrays.primitiveAttributes, polygons.length, "primitive"),
      groups: groupsFor(arrays.groups?.primitive, polygons.length, "primitive"),
    },
    detail: { count: 1, attributes: addAttributes(new Map(), arrays.detailAttributes, 1, "detail") },
    vertexPoint,
    primStart,
    primClosed,
    edgeGroups: new Map(Object.entries(arrays.edgeGroups ?? {}).map(([name, pairs]) => [name, normalizePairs(pairs)])),
  };
}

function addAttributes(
  into: Map<string, Attribute>,
  inputs: Readonly<Record<string, AttributeInput>> | undefined,
  rows: number,
  table: string,
): AttributeMap {
  if (inputs === undefined) return into;
  for (const [name, input] of Object.entries(inputs)) {
    if (input.values.length !== rows) {
      throw new Error(`geometryFromArrays: ${table} attribute ${name} has ${input.values.length} rows, expected ${rows}`);
    }
    into.set(name, attributeFromRows(input.type, input.values, input.default));
  }
  return into;
}

function groupsFor(
  inputs: Readonly<Record<string, readonly number[]>> | undefined,
  rows: number,
  table: string,
): GroupMap {
  const groups = new Map<string, Uint8Array>();
  if (inputs === undefined) return groups;
  for (const [name, members] of Object.entries(inputs)) {
    const membership = new Uint8Array(rows);
    for (let i = 0; i < members.length; i++) {
      const element = members[i] as number;
      if (!Number.isInteger(element) || element < 0 || element >= rows) {
        throw new Error(`geometryFromArrays: ${table} group ${name} names element ${element}, there are ${rows}`);
      }
      membership[element] = 1;
    }
    groups.set(name, membership);
  }
  return groups;
}
