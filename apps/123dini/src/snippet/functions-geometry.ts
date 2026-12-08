// Library entries: reading and changing geometry. These need a geometry, so they
// are not in the table of parm expressions. See functions-library.ts for how to
// add a function, and runtime-geometry.ts for the rules of reads and edits.
//
// A geometry argument is an input number (0 … 3) or, as in Houdini, a string
// (`"opinput:1"`): a reading function lists its int overloads and wraps them in
// `withStringGeometry`; its helper resolves the handle with `inputGeometry`
// (runtime-geometry.ts). `"op:/path"` stops the run with a problem.
import type { ElementClass } from "../geometry/index.js";
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, STRING, VECTOR, VECTOR2, VECTOR4, typeName, type Type } from "./types.js";

/** The types an attribute can be read as. */
const VALUE_TYPES: readonly Type[] = [INT, FLOAT, VECTOR2, VECTOR, VECTOR4, MATRIX2, MATRIX3, MATRIX, STRING];

/**
 * One overload per type an attribute can be read as, all taking `params`; `emit`
 * gets the JS of the arguments and the type's name as a JS string literal
 * (`"vector"`), the `tag` of the helpers. The context chooses the overload.
 */
export function valueReadOverloads(
  params: readonly Type[],
  emit: (args: readonly string[], tag: string) => string,
): Overload[] {
  return VALUE_TYPES.map((t) => ({ params, returns: t, emit: (args) => emit(args, JSON.stringify(typeName(t))) }));
}

/**
 * Each overload whose first parameter is a geometry given as an int, followed by
 * the same overload taking it as a string (`"opinput:1"`). The emitted helper
 * gets a number or a string and resolves it with `inputGeometry`.
 */
export function withStringGeometry(overloads: readonly Overload[]): Overload[] {
  return overloads.flatMap((o) => [o, { ...o, params: [STRING, ...o.params.slice(1)] }]);
}

/**
 * `<type> name(<geometry> geometry; string attribute; int element)`: an attribute
 * of one element of an input, one overload per value type; the context chooses
 * the type (`vector p = point(1, "P", @ptnum);`).
 */
export function attributeReadEntry(name: string, elementClass: ElementClass): FunctionEntry {
  return {
    name,
    overloads: withStringGeometry(
      valueReadOverloads(
        [INT, STRING, INT],
        ([geometry, attribute, element], tag) =>
          `h.geoattrib(ctx.inputs, ${geometry}, ${JSON.stringify(elementClass)}, ${attribute}, ${element}, ${tag})`,
      ),
    ),
  };
}

/** `geoself()`: the handle of the geometry the snippet is changing. */
function geoselfEntry(): FunctionEntry {
  return { name: "geoself", overloads: [{ params: [], returns: INT, emit: () => "0" }] };
}

/** `int addpoint(int geohandle; vector pos)`: a new point, added after the run; gives its number. */
function addpointEntry(): FunctionEntry {
  return {
    name: "addpoint",
    overloads: [{ params: [INT, VECTOR], returns: INT, emit: (args) => `h.addpoint(ctx.edits, ${args.join(", ")})` }],
  };
}

export function geometryFunctions(): FunctionEntry[] {
  return [attributeReadEntry("point", "point"), geoselfEntry(), addpointEntry()];
}
