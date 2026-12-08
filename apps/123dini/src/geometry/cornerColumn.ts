// Where a corner of a primitive reads an attribute from, for the file writers: the
// first table of an ordered list that holds it as a float of at least `size` values,
// as Houdini's exporters look for `uv`, `N` and `Cd` (a vertex attribute beats a point
// one, which beats a primitive one, then detail).
import type { ElementClass } from "./elementClass.js";
import { getAttribute, type Geometry } from "./geometry.js";

export type CornerColumn = { readonly values: Float32Array; readonly size: number; readonly by: ElementClass };

/** The float attribute `name` of at least `size` values per row from the first of `order` that has it, or undefined. */
export function cornerColumn(geometry: Geometry, name: string, size: number, order: readonly ElementClass[]): CornerColumn | undefined {
  for (const elementClass of order) {
    const attribute = getAttribute(geometry, elementClass, name);
    if (attribute !== undefined && attribute.type !== "int" && attribute.type !== "string" && attribute.size >= size) {
      return { values: attribute.values, size: attribute.size, by: elementClass };
    }
  }
  return undefined;
}

/** The row of `column` for the corner at linear vertex `vertex` of primitive `prim`. */
export function cornerColumnRow(column: CornerColumn, geometry: Geometry, vertex: number, prim: number): number {
  switch (column.by) {
    case "vertex":
      return vertex;
    case "point":
      return geometry.vertexPoint[vertex] as number;
    case "primitive":
      return prim;
    case "detail":
      return 0;
  }
}
