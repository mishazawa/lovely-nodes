// Library entries: reading and changing geometry. These need a geometry, so they
// are not in the table of parm expressions. See functions-library.ts for how to
// add a function, and runtime-geometry.ts for the rules of reads and edits.
//
// A geometry argument is an input number (0 … 3). Houdini's string form
// (`"opinput:1"`, `"op:/path"`) is not supported yet.
import type { ElementClass } from "../geometry/index.js";
import type { FunctionEntry } from "./functions.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, STRING, VECTOR, VECTOR2, VECTOR4, typeName, type Type } from "./types.js";

/** The types an attribute can be read as. */
const VALUE_TYPES: readonly Type[] = [INT, FLOAT, VECTOR2, VECTOR, VECTOR4, MATRIX2, MATRIX3, MATRIX, STRING];

/**
 * `<type> name(int geometry; string attribute; int element)`: an attribute of one
 * element of an input, one overload per value type; the context chooses the type
 * (`vector p = point(1, "P", @ptnum);`).
 */
function attributeReadEntry(name: string, elementClass: ElementClass): FunctionEntry {
  return {
    name,
    overloads: VALUE_TYPES.map((t) => ({
      params: [INT, STRING, INT],
      returns: t,
      emit: ([geometry, attribute, element]) =>
        `h.geoattrib(ctx.inputs, ${geometry}, ${JSON.stringify(elementClass)}, ${attribute}, ${element}, ${JSON.stringify(typeName(t))})`,
    })),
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
