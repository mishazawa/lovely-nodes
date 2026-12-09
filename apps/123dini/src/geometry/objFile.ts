// Wavefront OBJ, written (export, #30). Every point is a `v`; a closed polygon of three
// or more corners is an `f`, an open polyline (or a closed polygon of two) an `l`.
// `uv` (vertex, else point) becomes `vt`, `N` (vertex, else point) `vn`, one per row
// of the table it is on, so a point attribute is written once per point. Groups and
// other attributes are not written. Pure: the geometry is only read.
import { cornerColumn, type CornerColumn } from "./cornerColumn.js";
import { positions, type Geometry } from "./geometry.js";

/** The geometry as the text of an `.obj` file. */
export function writeObj(geometry: Geometry): string {
  const lines: string[] = ["# 123dini"];
  const p = positions(geometry).values;
  for (let point = 0; point < geometry.points.count; point++) lines.push(`v ${row(p, 3, point, 3)}`);
  const uv = cornerColumn(geometry, "uv", 2, ["vertex", "point"]);
  if (uv !== undefined) for (let r = 0; r < rowsOf(geometry, uv); r++) lines.push(`vt ${row(uv.values, uv.size, r, 2)}`);
  const n = cornerColumn(geometry, "N", 3, ["vertex", "point"]);
  if (n !== undefined) for (let r = 0; r < rowsOf(geometry, n); r++) lines.push(`vn ${row(n.values, n.size, r, 3)}`);

  const { primStart, vertexPoint, primClosed } = geometry;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (end - start < 2) continue;
    const face = primClosed[prim] === 1 && end - start >= 3;
    const corners: string[] = [];
    for (let v = start; v < end; v++) {
      const point = (vertexPoint[v] as number) + 1;
      if (!face) {
        corners.push(String(point));
        continue;
      }
      const t = uv === undefined ? "" : String(columnRow(uv, vertexPoint, v) + 1);
      const normal = n === undefined ? "" : String(columnRow(n, vertexPoint, v) + 1);
      corners.push(normal !== "" ? `${point}/${t}/${normal}` : t !== "" ? `${point}/${t}` : String(point));
    }
    // A closed polygon of two corners is one segment; an open polyline is written as it goes.
    lines.push(`${face ? "f" : "l"} ${corners.join(" ")}`);
  }
  return `${lines.join("\n")}\n`;
}

function rowsOf(geometry: Geometry, column: CornerColumn): number {
  return column.by === "vertex" ? geometry.vertexPoint.length : geometry.points.count;
}

function columnRow(column: CornerColumn, vertexPoint: Int32Array, vertex: number): number {
  return column.by === "vertex" ? vertex : (vertexPoint[vertex] as number);
}

/** The first `count` values of row `r` of a column of `size` values per row. */
function row(values: Float32Array, size: number, r: number, count: number): string {
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(formatValue(values[r * size + i] as number));
  return out.join(" ");
}

/** Six significant digits, as the spreadsheet shows, and never `-0`. */
function formatValue(value: number): string {
  if (Object.is(value, -0)) return "0";
  return String(Number(value.toPrecision(7)));
}
