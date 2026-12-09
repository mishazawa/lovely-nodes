// Checks a geometry's invariants. For tests and for catching broken operations
// early; it returns problems instead of throwing so a test can show all of them.
import { attributeRowCount, type Attribute } from "./attribute.js";
import { attributeSize } from "./attributeType.js";
import type { AttributeMap, Geometry, GroupMap } from "./geometry.js";

/** Every broken invariant of `geometry`, as readable sentences; empty when it is sound. */
export function checkGeometry(geometry: Geometry): string[] {
  const problems: string[] = [];
  const { points, vertices, primitives, detail, vertexPoint, primStart, primClosed } = geometry;

  for (const [name, pairs] of geometry.edgeGroups) {
    if (pairs.length % 2 !== 0) problems.push(`edge group ${name}: ${pairs.length} numbers, not pairs`);
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      const a = pairs[i] as number;
      const b = pairs[i + 1] as number;
      if (a < 0 || b >= points.count || a >= b) problems.push(`edge group ${name}: pair ${a}-${b} is not two points of ${points.count} in order`);
      else if (i >= 2 && (pairs[i - 2] as number) * points.count + (pairs[i - 1] as number) >= a * points.count + b) problems.push(`edge group ${name}: pair ${a}-${b} is out of order or repeated`);
    }
  }

  const p = points.attributes.get("P");
  if (p === undefined) problems.push("points have no P attribute");
  else if (p.type !== "vector") problems.push(`P is ${p.type}, not vector`);

  if (vertexPoint.length !== vertices.count) {
    problems.push(`vertexPoint has ${vertexPoint.length} entries for ${vertices.count} vertices`);
  }
  for (let v = 0; v < vertexPoint.length; v++) {
    const point = vertexPoint[v] as number;
    if (point < 0 || point >= points.count) problems.push(`vertex ${v} refers to point ${point} of ${points.count}`);
  }

  if (primStart.length !== primitives.count + 1) {
    problems.push(`primStart has ${primStart.length} entries for ${primitives.count} primitives (expected count + 1)`);
  }
  if (primStart.length > 0) {
    if (primStart[0] !== 0) problems.push(`primStart[0] is ${primStart[0]}, not 0`);
    for (let i = 1; i < primStart.length; i++) {
      if ((primStart[i] as number) < (primStart[i - 1] as number)) problems.push(`primStart decreases at ${i}`);
    }
    const last = primStart[primStart.length - 1];
    if (last !== vertices.count) problems.push(`primStart ends at ${last}, there are ${vertices.count} vertices`);
  }

  if (primClosed.length !== primitives.count) {
    problems.push(`primClosed has ${primClosed.length} entries for ${primitives.count} primitives`);
  }
  for (let prim = 0; prim < primClosed.length; prim++) {
    if ((primClosed[prim] as number) > 1) {
      problems.push(`primClosed of primitive ${prim} is ${primClosed[prim]}, not 0 or 1`);
      break;
    }
  }

  if (detail.count !== 1) problems.push(`detail has ${detail.count} rows, not 1`);

  checkAttributes(problems, "point", points.attributes, points.count);
  checkAttributes(problems, "vertex", vertices.attributes, vertices.count);
  checkAttributes(problems, "primitive", primitives.attributes, primitives.count);
  checkAttributes(problems, "detail", detail.attributes, 1);
  checkGroups(problems, "point", points.groups, points.count);
  checkGroups(problems, "vertex", vertices.groups, vertices.count);
  checkGroups(problems, "primitive", primitives.groups, primitives.count);
  return problems;
}

function checkAttributes(problems: string[], table: string, attributes: AttributeMap, rows: number): void {
  for (const [name, attribute] of attributes) {
    const where = `${table} attribute ${name}`;
    if (attribute.size !== attributeSize(attribute.type)) {
      problems.push(`${where}: size ${attribute.size} does not match type ${attribute.type}`);
      continue;
    }
    if (!Number.isInteger(attributeRowCount(attribute)) || attributeRowCount(attribute) !== rows) {
      problems.push(`${where}: column holds ${columnLength(attribute)} values for ${rows} rows of size ${attribute.size}`);
    }
    if (attribute.type !== "int" && attribute.type !== "string" && attribute.default.length !== attribute.size) {
      problems.push(`${where}: default has ${attribute.default.length} values, not ${attribute.size}`);
    }
    if (attribute.type === "string") {
      for (let row = 0; row < attribute.indices.length; row++) {
        const index = attribute.indices[row] as number;
        if (index < 0 || index >= attribute.strings.length) {
          problems.push(`${where}: row ${row} indexes string ${index} of ${attribute.strings.length}`);
          break;
        }
      }
    }
  }
}

function columnLength(attribute: Attribute): number {
  return attribute.type === "string" ? attribute.indices.length : attribute.values.length;
}

function checkGroups(problems: string[], table: string, groups: GroupMap, rows: number): void {
  for (const [name, membership] of groups) {
    if (membership.length !== rows) problems.push(`${table} group ${name}: ${membership.length} entries for ${rows} rows`);
    for (let row = 0; row < membership.length; row++) {
      if ((membership[row] as number) > 1) {
        problems.push(`${table} group ${name}: row ${row} is ${membership[row]}, not 0 or 1`);
        break;
      }
    }
  }
}
