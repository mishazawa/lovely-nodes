// The spreadsheet's content as plain data: one row per element of one class, one
// column per attribute component (`P[x] P[y] P[z]`), then one per group. Pure, so
// it is tested headless; the DOM table is drawn from it in main.ts.
import {
  attributeSize,
  readAttributeRow,
  tableOf,
  type Attribute,
  type AttributeType,
  type ElementClass,
  type Geometry,
} from "../geometry/index.js";

export const SPREADSHEET_ROW_LIMIT = 1000;

export type SpreadsheetTable = {
  /** Column headings; the first is the element number. */
  readonly columns: readonly string[];
  /** Cell texts, at most `limit` rows. */
  readonly rows: readonly (readonly string[])[];
  /** How many elements the class has; more than `rows.length` when the table is cut. */
  readonly total: number;
};

const VECTOR_COMPONENTS = ["x", "y", "z", "w"];

/** Component suffixes of a type: `[x]`… for vectors, `[0]`… for matrices, none for one value. */
export function componentNames(type: AttributeType): readonly string[] {
  const size = attributeSize(type);
  if (size === 1) return [""];
  if (type === "vector2" || type === "vector" || type === "vector4") {
    return VECTOR_COMPONENTS.slice(0, size).map((c) => `[${c}]`);
  }
  return Array.from({ length: size }, (_, i) => `[${i}]`);
}

/** A float as people read it: at most 6 significant digits, no float32 noise (`0.1`, not `0.100000001`). */
export function formatNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toPrecision(6)));
}

function cellsOf(attribute: Attribute, row: number): string[] {
  if (attribute.type === "string") return [readAttributeRow(attribute, row)];
  if (attribute.type === "int") return [String(readAttributeRow(attribute, row))];
  return readAttributeRow(attribute, row).map(formatNumber);
}

const NUMBER_HEADING: Readonly<Record<ElementClass, string>> = {
  point: "point",
  vertex: "vertex",
  primitive: "prim",
  detail: "detail",
};

export function spreadsheetTable(geometry: Geometry, elementClass: ElementClass, limit: number = SPREADSHEET_ROW_LIMIT): SpreadsheetTable {
  const table = tableOf(geometry, elementClass);
  const attributes = [...table.attributes];
  const groups = "groups" in table ? [...table.groups] : [];

  const columns: string[] = [NUMBER_HEADING[elementClass]];
  // A vertex row also names its point, as Houdini's spreadsheet does.
  if (elementClass === "vertex") columns.push("→ point");
  for (const [name, attribute] of attributes) {
    for (const suffix of componentNames(attribute.type)) columns.push(`${name}${suffix}`);
  }
  for (const [name] of groups) columns.push(`group:${name}`);

  const shown = Math.min(table.count, Math.max(0, limit));
  const rows: string[][] = [];
  for (let row = 0; row < shown; row++) {
    const cells: string[] = [String(row)];
    if (elementClass === "vertex") cells.push(String(geometry.vertexPoint[row] ?? ""));
    for (const [, attribute] of attributes) cells.push(...cellsOf(attribute, row));
    for (const [, members] of groups) cells.push(String(members[row] ?? 0));
    rows.push(cells);
  }
  return { columns, rows, total: table.count };
}
