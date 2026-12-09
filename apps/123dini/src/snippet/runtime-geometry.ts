// Run-time helpers of the geometry functions of the library
// (functions-geometry.ts): resolving a geometry handle and reading attributes
// of the inputs by name.
//
// Reads (`point`, and `prim`, `vertex`, `detail`, … in runtime-attrib.ts) see the
// inputs as they came in, never what the run is writing. Changes (`addpoint`,
// `removepoint`, `addprim`, `setpointattrib`, …; runtime-edits.ts) are queued and
// applied to the result after every element has run (run-edits.ts), so no
// element sees another's changes.
import { tableOf, type Attribute, type ElementClass, type Geometry } from "../geometry/index.js";
import { zeroOfTag, type Tag } from "./runtime-arrays.js";
import { runLimit } from "./runtime-limits.js";

// The edit queue and its helpers live in runtime-edits.ts.
export { addpoint, geometryEdits, type GeometryEdits } from "./runtime-edits.js";

/**
 * The geometry a handle names: an input number (0 … 3) or Houdini's string form
 * `"opinput:N"`. Every library function that takes a geometry argument resolves
 * it here, so its int and string overloads (functions-geometry.ts,
 * `withStringGeometry`) share one helper. A number or `"opinput:N"` with no
 * input there, and any other string (Houdini reads it as a file), give
 * undefined: the reading function gives its zero.
 *
 * `"op:/path"` names a node: an operation knows nothing of the graph, so the path
 * cannot be resolved. It stops the run with a problem saying to wire that node
 * into an input instead.
 * // houdini-check: whether Houdini accepts spaces or a sign in "opinput:N".
 */
export function inputGeometry(
  inputs: readonly (Geometry | undefined)[],
  handle: number | string,
): Geometry | undefined {
  if (typeof handle === "number") return Number.isInteger(handle) && handle >= 0 ? inputs[handle] : undefined;
  const opinput = /^opinput:([0-9]+)$/.exec(handle);
  if (opinput !== null) return inputs[Number(opinput[1])];
  if (handle.startsWith("op:")) {
    runLimit(
      `cannot read geometry ${JSON.stringify(handle)}: a snippet reads only its node's inputs; ` +
        'wire that node into an input and read it as "opinput:N" or N',
    );
  }
  return undefined;
}

/**
 * The value of attribute `name` of element `row` of the geometry `handle` names
 * (`inputGeometry`), as the type `tag` names (`"int"`, `"float"`, `"vector"`, …,
 * `"string"`).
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
  handle: number | string,
  elementClass: ElementClass,
  name: string,
  row: number,
  tag: Tag,
): unknown {
  const geometry = inputGeometry(inputs, handle);
  if (geometry === undefined) return zeroOfTag(tag);
  const table = tableOf(geometry, elementClass);
  const attribute = table.attributes.get(name);
  if (attribute === undefined || !Number.isInteger(row) || row < 0 || row >= table.count) return zeroOfTag(tag);
  return attributeValue(attribute, row, tag);
}

function attributeValue(attribute: Attribute, row: number, tag: Tag): unknown {
  if (attribute.type === "string") {
    if (tag !== "string") return zeroOfTag(tag);
    return attribute.strings[attribute.indices[row] as number] ?? attribute.default;
  }
  return numericValue(attribute.values, attribute.size, row, tag);
}

/** Row `row` of `size` numbers per row, as the type `tag` names (see `geoattrib`); a string gives "". */
export function numericValue(values: ArrayLike<number>, size: number, row: number, tag: Tag): unknown {
  const zero = zeroOfTag(tag);
  if (tag === "int") return Math.trunc(values[row * size] as number) | 0;
  if (tag === "float") return values[row * size] as number;
  if (!Array.isArray(zero)) return zero;
  const out = zero as number[];
  const shared = Math.min(size, out.length);
  for (let c = 0; c < shared; c++) out[c] = values[row * size + c] as number;
  return out;
}
