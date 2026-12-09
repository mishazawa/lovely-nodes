// The spreadsheet's content as plain data: one row per element of one class, one
// column per attribute component (`P[x] P[y] P[z]`), then one per group. Pure, so
// it is tested headless; the DOM table is drawn from it in sheetView.ts.
import {
  attributeSize,
  readAttributeRow,
  tableOf,
  type Attribute,
  type AttributeType,
  type ElementClass,
  type Geometry,
} from "../geometry/index.js";

/** Which rows to build: the first and how many. Only these are drawn (virtual rows). */
export type RowWindow = { readonly start: number; readonly count: number };

export type SpreadsheetTable = {
  /** Column headings; the first is the element number. */
  readonly columns: readonly string[];
  /** Cell texts of the rows in the window, from `start`. */
  readonly rows: readonly (readonly string[])[];
  /** The element number of the first row in `rows`. */
  readonly start: number;
  /** How many elements the class has. */
  readonly total: number;
};

/**
 * The rows a scrolled list shows: those under `height` pixels from `scrollTop`, with
 * `overscan` more above and below so a fast scroll does not flash empty rows.
 */
export function visibleRows(scrollTop: number, height: number, rowHeight: number, total: number, overscan = 10): RowWindow {
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const last = Math.min(total, Math.ceil((scrollTop + height) / rowHeight) + overscan);
  return { start: Math.min(first, total), count: Math.max(0, last - first) };
}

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

export function spreadsheetTable(geometry: Geometry, elementClass: ElementClass, window?: RowWindow): SpreadsheetTable {
  const table = tableOf(geometry, elementClass);
  const attributes = [...table.attributes];
  const groups = "groups" in table ? [...table.groups] : [];

  const columns: string[] = [NUMBER_HEADING[elementClass]];
  // A vertex row also names its point, as Houdini's spreadsheet does.
  if (elementClass === "vertex") columns.push("→ point");
  // A primitive row says whether it is closed (Houdini's `closed` intrinsic, ADR 0014).
  if (elementClass === "primitive") columns.push("closed");
  for (const [name, attribute] of attributes) {
    for (const suffix of componentNames(attribute.type)) columns.push(`${name}${suffix}`);
  }
  for (const [name] of groups) columns.push(`group:${name}`);

  const start = Math.min(table.count, Math.max(0, window?.start ?? 0));
  const end = Math.min(table.count, start + Math.max(0, window?.count ?? table.count));
  const rows: string[][] = [];
  for (let row = start; row < end; row++) {
    const cells: string[] = [String(row)];
    if (elementClass === "vertex") cells.push(String(geometry.vertexPoint[row] ?? ""));
    if (elementClass === "primitive") cells.push(String(geometry.primClosed[row] ?? ""));
    for (const [, attribute] of attributes) cells.push(...cellsOf(attribute, row));
    for (const [, members] of groups) cells.push(String(members[row] ?? 0));
    rows.push(cells);
  }
  return { columns, rows, start, total: table.count };
}
