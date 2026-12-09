// Where a drawn corner reads a vector attribute (`N`, `Cd`) from: the first of an
// ordered list of tables that holds it as a vector, as Houdini's viewport does
// (a vertex attribute beats a point one, which beats a primitive one, then detail).
import { getAttribute, type ElementClass, type Geometry } from "../geometry/index.js";

export type CornerSource = { readonly values: Float32Array; readonly by: ElementClass };

/** The vector attribute `name` from the first of `order` that has it as a vector, or undefined. */
export function cornerSource(geometry: Geometry, name: string, order: readonly ElementClass[]): CornerSource | undefined {
  for (const elementClass of order) {
    const attribute = getAttribute(geometry, elementClass, name);
    if (attribute !== undefined && attribute.type === "vector") return { values: attribute.values, by: elementClass };
  }
  return undefined;
}

/** The row of `source` for the corner at linear vertex `vertex` of primitive `prim`. */
export function cornerRow(source: CornerSource, geometry: Geometry, vertex: number, prim: number): number {
  switch (source.by) {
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
