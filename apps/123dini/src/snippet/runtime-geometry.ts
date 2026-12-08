// Run-time helpers of the geometry functions of the library
// (functions-geometry.ts): reading attributes of the inputs by name, and the
// queue of edits a run makes to its geometry.
//
// Reads (`point`, later `prim`, `vertex`, `detail`) see the inputs as they came
// in, never what the run is writing. Changes (`addpoint`, later `removepoint`,
// `addprim`, `setpointattrib`, …) are queued and applied to the result after
// every element has run (run.ts), so no element sees another's changes.
import type { Attribute, ElementClass, Geometry } from "../geometry/index.js";
import { zeroOfTag, type Tag } from "./runtime-arrays.js";
import { MAX_ARRAY_LENGTH, runLimit } from "./runtime-limits.js";

/** What a run has asked to change in its geometry so far. */
export type GeometryEdits = {
  /** Points of the geometry before the run: the first added point gets this number. */
  readonly pointCount: number;
  /** `xyz` per added point, in the order they were added. */
  readonly addedPoints: number[];
};

export function geometryEdits(geometry: Geometry | undefined): GeometryEdits {
  return { pointCount: geometry === undefined ? 0 : geometry.points.count, addedPoints: [] };
}

/**
 * `addpoint(geohandle, pos)`: queues a new point and gives the number it will
 * have. Only the run's own geometry can change: any `geohandle` but 0
 * (`geoself()`) adds nothing and gives -1.
 */
export function addpoint(edits: GeometryEdits, geohandle: number, position: readonly number[]): number {
  if (geohandle !== 0) return -1;
  const added = edits.addedPoints.length / 3;
  if (edits.pointCount + added >= MAX_ARRAY_LENGTH) runLimit(`the geometry would grow past ${MAX_ARRAY_LENGTH} points`);
  edits.addedPoints.push(position[0] as number, position[1] as number, position[2] as number);
  return edits.pointCount + added;
}

/**
 * The value of attribute `name` of element `row` of input `input`, as the type
 * `tag` names (`"int"`, `"float"`, `"vector"`, …, `"string"`).
 *
 * A missing input or attribute, or an element number out of range, gives the
 * type's zero. A numeric attribute read as another numeric type converts: an int
 * or float takes the first component (an int truncates), a vector or matrix
 * takes as many components as both have and zeros for the rest. A string read
 * as a number, or a number as a string, gives the zero.
 * // houdini-check: the conversions between numeric types of different sizes.
 */
export function geoattrib(
  inputs: readonly (Geometry | undefined)[],
  input: number,
  elementClass: ElementClass,
  name: string,
  row: number,
  tag: Tag,
): unknown {
  const geometry = inputs[input];
  if (geometry === undefined) return zeroOfTag(tag);
  const table =
    elementClass === "point"
      ? geometry.points
      : elementClass === "vertex"
        ? geometry.vertices
        : elementClass === "primitive"
          ? geometry.primitives
          : geometry.detail;
  const attribute = table.attributes.get(name);
  if (attribute === undefined || !Number.isInteger(row) || row < 0 || row >= table.count) return zeroOfTag(tag);
  return attributeValue(attribute, row, tag);
}

function attributeValue(attribute: Attribute, row: number, tag: Tag): unknown {
  if (attribute.type === "string") {
    if (tag !== "string") return zeroOfTag(tag);
    return attribute.strings[attribute.indices[row] as number] ?? attribute.default;
  }
  const size = attribute.size;
  const values = attribute.values;
  const zero = zeroOfTag(tag);
  if (tag === "int") return Math.trunc(values[row * size] as number) | 0;
  if (tag === "float") return values[row * size] as number;
  if (!Array.isArray(zero)) return zero;
  const out = zero as number[];
  const shared = Math.min(size, out.length);
  for (let c = 0; c < shared; c++) out[c] = values[row * size + c] as number;
  return out;
}
