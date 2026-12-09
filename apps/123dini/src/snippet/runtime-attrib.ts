// Run-time helpers of the attribute reads of the library (functions-attrib.ts):
// `vertex` by primitive and corner, `attrib` by class name, element counts, and
// whether an attribute exists, its type and its size. Like `point`, they see the
// inputs as they came in and resolve their geometry argument with
// `inputGeometry` (runtime-geometry.ts). A missing input, attribute or element
// gives the zero (-1 for a type).
import {
  attributeSize,
  elementCount,
  groupTableOf,
  tableOf,
  type ElementClass,
  type Geometry,
  type GroupClass,
} from "../geometry/index.js";
import { zeroOfTag, type Tag } from "./runtime-arrays.js";
import { geoattrib, inputGeometry, numericValue } from "./runtime-geometry.js";

type Inputs = readonly (Geometry | undefined)[];

/** What an `attribclass` string names: a table of attributes, a class of groups, or nothing we know. */
type ClassTarget =
  | { readonly type: "attribute"; readonly elementClass: ElementClass }
  | { readonly type: "group"; readonly groupClass: GroupClass }
  | undefined;

/**
 * Houdini's `attribclass` strings: `"detail"` (or `"global"`), `"point"`,
 * `"prim"` (or `"primitive"`), `"vertex"`, and `"pointgroup"`, `"primgroup"`,
 * `"vertexgroup"` to read a group as an int attribute (1 for a member).
 */
function classTarget(attribclass: string): ClassTarget {
  switch (attribclass) {
    case "detail":
    case "global":
      return { type: "attribute", elementClass: "detail" };
    case "point":
      return { type: "attribute", elementClass: "point" };
    case "prim":
    case "primitive":
      return { type: "attribute", elementClass: "primitive" };
    case "vertex":
      return { type: "attribute", elementClass: "vertex" };
    case "pointgroup":
      return { type: "group", groupClass: "point" };
    case "primgroup":
      return { type: "group", groupClass: "primitive" };
    case "vertexgroup":
      return { type: "group", groupClass: "vertex" };
    default:
      return undefined;
  }
}

/**
 * `vertex(geometry, name, primnum, vertex)`: the attribute of corner `vertex` of
 * primitive `primnum`. A primitive or corner out of range gives the zero.
 * // houdini-check: whether primnum -1 makes `vertex` a linear vertex number.
 */
export function primvertexattrib(
  inputs: Inputs,
  handle: number | string,
  name: string,
  primnum: number,
  corner: number,
  tag: Tag,
): unknown {
  const geometry = inputGeometry(inputs, handle);
  if (geometry === undefined || primnum < 0 || primnum >= geometry.primitives.count) return zeroOfTag(tag);
  const start = geometry.primStart[primnum] as number;
  const end = geometry.primStart[primnum + 1] as number;
  if (corner < 0 || corner >= end - start) return zeroOfTag(tag);
  return geoattrib(inputs, handle, "vertex", name, start + corner, tag);
}

/**
 * `attrib(geometry, attribclass, name, elemnum)`: the attribute of one element of
 * the class `attribclass` names (`classTarget`); `elemnum` is ignored for the
 * detail. An unknown class gives the zero.
 */
export function attrib(
  inputs: Inputs,
  handle: number | string,
  attribclass: string,
  name: string,
  elemnum: number,
  tag: Tag,
): unknown {
  const target = classTarget(attribclass);
  if (target === undefined) return zeroOfTag(tag);
  if (target.type === "attribute") {
    return geoattrib(inputs, handle, target.elementClass, name, target.elementClass === "detail" ? 0 : elemnum, tag);
  }
  const geometry = inputGeometry(inputs, handle);
  if (geometry === undefined) return zeroOfTag(tag);
  const table = groupTableOf(geometry, target.groupClass);
  const group = table.groups.get(name);
  if (group === undefined || !Number.isInteger(elemnum) || elemnum < 0 || elemnum >= table.count) return zeroOfTag(tag);
  return numericValue(group, 1, elemnum, tag);
}

/** `npoints`, `nprimitives`, `nvertices`: the rows of one table of a geometry; 0 for a missing input. */
export function geocount(inputs: Inputs, handle: number | string, elementClass: ElementClass): number {
  const geometry = inputGeometry(inputs, handle);
  return geometry === undefined ? 0 : elementCount(geometry, elementClass);
}

/** What `attribclass`/`name` names on the geometry: an attribute's type, "group", or undefined if absent. */
function attribKind(inputs: Inputs, handle: number | string, attribclass: string, name: string) {
  const target = classTarget(attribclass);
  const geometry = inputGeometry(inputs, handle);
  if (target === undefined || geometry === undefined) return undefined;
  if (target.type === "group") return groupTableOf(geometry, target.groupClass).groups.has(name) ? "group" : undefined;
  return tableOf(geometry, target.elementClass).attributes.get(name)?.type;
}

/** `hasattrib` and the `has<class>attrib` family: 1 if the attribute (or group) exists, else 0. */
export function hasattrib(inputs: Inputs, handle: number | string, attribclass: string, name: string): number {
  return attribKind(inputs, handle, attribclass, name) === undefined ? 0 : 1;
}

/**
 * `attribtype` and the `<class>attribtype` family, Houdini's codes: -1 missing or
 * unknown class, 0 int, 1 float or any float tuple (vector, matrix), 2 string.
 * A group read as an attribute is an int.
 * // houdini-check: the type code of a group ("pointgroup").
 */
export function attribtype(inputs: Inputs, handle: number | string, attribclass: string, name: string): number {
  const kind = attribKind(inputs, handle, attribclass, name);
  if (kind === undefined) return -1;
  if (kind === "int" || kind === "group") return 0;
  if (kind === "string") return 2;
  return 1;
}

/**
 * `attribsize` and the `<class>attribsize` family: the number of components (3
 * for a vector, 16 for a 4×4 matrix, 1 for an int, a float, a string or a
 * group); 0 for a missing attribute or unknown class.
 */
export function attribsize(inputs: Inputs, handle: number | string, attribclass: string, name: string): number {
  const kind = attribKind(inputs, handle, attribclass, name);
  if (kind === undefined) return 0;
  return kind === "group" ? 1 : attributeSize(kind);
}
