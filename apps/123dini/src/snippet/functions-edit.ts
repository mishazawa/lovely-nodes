// Library entries: changing the run's own geometry (setting attributes of any
// element, adding and removing elements). Every one queues an edit in
// `ctx.edits` (runtime-edits.ts), applied after the last element (run-edits.ts
// has the order). Not in the table of parm expressions. Signatures follow the
// SideFX reference pages, limited to the types we have: array and dict
// attributes are not supported, nor open polylines.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, STRING, VECTOR, VECTOR2, VECTOR4, arrayOf, typeName, type Type } from "./types.js";

/** The types an attribute value can have. */
const VALUE_TYPES: readonly Type[] = [INT, FLOAT, VECTOR2, VECTOR, VECTOR4, MATRIX2, MATRIX3, MATRIX, STRING];

/**
 * One overload per value type, with and without the trailing `string mode`.
 * `call` gets the JS of the arguments before the value, the value, its type
 * name and the mode.
 */
function setterOverloads(
  before: readonly Type[],
  call: (args: readonly string[], value: string, tag: string, mode: string) => string,
): Overload[] {
  const overloads: Overload[] = [];
  for (const t of VALUE_TYPES) {
    const tag = JSON.stringify(typeName(t));
    overloads.push({
      params: [...before, t],
      returns: INT,
      emit: (args) => call(args.slice(0, before.length), args[before.length] as string, tag, '"set"'),
    });
    overloads.push({
      params: [...before, t, STRING],
      returns: INT,
      emit: (args) => call(args.slice(0, before.length), args[before.length] as string, tag, args[before.length + 1] as string),
    });
  }
  return overloads;
}

/** `int setpointattrib(int geohandle; string name; int point_num; <type> value; string mode = "set")` and `setprimattrib`. */
function elementSetter(name: string, className: string): FunctionEntry {
  return {
    name,
    overloads: setterOverloads([INT, STRING, INT], ([geo, attribute, element], value, tag, mode) =>
      `h.setattrib(ctx.edits, ${geo}, ${JSON.stringify(className)}, ${attribute}, ${element}, -1, ${value}, ${tag}, ${mode})`,
    ),
  };
}

/**
 * `setvertexattrib(int geohandle; string name; int prim_num; int vertex_num; <type> value; string mode = "set")`:
 * `prim_num` -1 makes `vertex_num` a linear vertex number.
 */
function vertexSetter(): FunctionEntry {
  return {
    name: "setvertexattrib",
    overloads: setterOverloads([INT, STRING, INT, INT], ([geo, attribute, prim, vertex], value, tag, mode) =>
      `h.setattrib(ctx.edits, ${geo}, "vertex", ${attribute}, ${prim}, ${vertex}, ${value}, ${tag}, ${mode})`,
    ),
  };
}

/** `setdetailattrib(int geohandle; string name; <type> value; string mode = "set")`. */
function detailSetter(): FunctionEntry {
  return {
    name: "setdetailattrib",
    overloads: setterOverloads([INT, STRING], ([geo, attribute], value, tag, mode) =>
      `h.setattrib(ctx.edits, ${geo}, "detail", ${attribute}, 0, -1, ${value}, ${tag}, ${mode})`,
    ),
  };
}

/** `setattrib(int geohandle; string attribclass; string name; int element_num; int vertex_num; <type> value; string mode = "set")`. */
function genericSetter(): FunctionEntry {
  return {
    name: "setattrib",
    overloads: setterOverloads([INT, STRING, STRING, INT, INT], ([geo, className, attribute, element, vertex], value, tag, mode) =>
      `h.setattrib(ctx.edits, ${geo}, ${className}, ${attribute}, ${element}, ${vertex}, ${value}, ${tag}, ${mode})`,
    ),
  };
}

/** `addprim(geohandle, type)`, with 1 to 4 points, or an array of points. */
function addprimEntry(): FunctionEntry {
  const withPoints = (count: number): Overload => ({
    params: [INT, STRING, ...new Array<Type>(count).fill(INT)],
    returns: INT,
    emit: ([geo, type, ...points]) => `h.addprim(ctx.edits, ${geo}, ${type}, [${points.join(", ")}])`,
  });
  return {
    name: "addprim",
    overloads: [
      withPoints(0),
      withPoints(1),
      withPoints(2),
      withPoints(3),
      withPoints(4),
      {
        params: [INT, STRING, arrayOf(INT)],
        returns: INT,
        emit: ([geo, type, points]) => `h.addprim(ctx.edits, ${geo}, ${type}, ${points})`,
      },
    ],
  };
}

function simple(name: string, params: readonly Type[], emit: (args: readonly string[]) => string): FunctionEntry {
  return { name, overloads: [{ params, returns: INT, emit }] };
}

export function editFunctions(): FunctionEntry[] {
  return [
    elementSetter("setpointattrib", "point"),
    elementSetter("setprimattrib", "prim"),
    vertexSetter(),
    detailSetter(),
    genericSetter(),
    addprimEntry(),
    simple("addvertex", [INT, INT, INT], (args) => `h.addvertex(ctx.edits, ${args.join(", ")})`),
    // `addpoint(geohandle, point_number)`: a copy of a point; the vector form is in functions-geometry.ts.
    simple("addpoint", [INT, INT], (args) => `h.addpointcopy(ctx.edits, ${args.join(", ")})`),
    {
      name: "removepoint",
      overloads: [
        { params: [INT, INT], returns: INT, emit: (args) => `h.removepoint(ctx.edits, ${args.join(", ")}, 1)` },
        { params: [INT, INT, INT], returns: INT, emit: (args) => `h.removepoint(ctx.edits, ${args.join(", ")})` },
      ],
    },
    simple("removeprim", [INT, INT, INT], (args) => `h.removeprim(ctx.edits, ${args.join(", ")})`),
    simple("removevertex", [INT, INT], (args) => `h.removevertex(ctx.edits, ${args.join(", ")})`),
  ];
}
