// Library entries: reading the attributes of any class of an input, element
// counts, and whether an attribute exists, its type and its size (`prim`,
// `vertex`, `detail`, `attrib`, `npoints`, `hasattrib`, `attribtype`,
// `attribsize`, …). Built like `point` (functions-geometry.ts): every geometry
// argument is an int or a string handle (`withStringGeometry`), and the helpers
// (runtime-attrib.ts, runtime-geometry.ts) see the inputs as they came in.
import type { FunctionEntry, Overload } from "./functions.js";
import { attributeReadEntry, valueReadOverloads, withStringGeometry } from "./functions-geometry.js";
import { INT, STRING, type Type } from "./types.js";

function entry(name: string, overloads: readonly Overload[]): FunctionEntry {
  return { name, overloads: withStringGeometry(overloads) };
}

/** An int function of a geometry and more arguments: `<name>(<geometry>, …params)`. */
function intEntry(name: string, params: readonly Type[], emit: (args: readonly string[]) => string): FunctionEntry {
  return entry(name, [{ params: [INT, ...params], returns: INT, emit }]);
}

/** `vertex(geometry, name, linearvertex)` and `vertex(geometry, name, primnum, vertex)`. */
function vertexEntry(): FunctionEntry {
  const linear = attributeReadEntry("vertex", "vertex").overloads;
  const byPrim = valueReadOverloads(
    [INT, STRING, INT, INT],
    ([geometry, name, prim, corner], tag) =>
      `h.primvertexattrib(ctx.inputs, ${geometry}, ${name}, ${prim}, ${corner}, ${tag})`,
  );
  return { name: "vertex", overloads: [...linear, ...withStringGeometry(byPrim)] };
}

/** `detail(geometry, name)` and `detail(geometry, name, ignored)`. */
function detailEntry(): FunctionEntry {
  const read = (geometry: string | undefined, name: string | undefined, tag: string) =>
    `h.geoattrib(ctx.inputs, ${geometry}, "detail", ${name}, 0, ${tag})`;
  return entry("detail", [
    ...valueReadOverloads([INT, STRING], ([geometry, name], tag) => read(geometry, name, tag)),
    ...valueReadOverloads([INT, STRING, INT], ([geometry, name], tag) => read(geometry, name, tag)),
  ]);
}

/** `attrib(geometry, attribclass, name, elemnum)`. */
function attribEntry(): FunctionEntry {
  return entry(
    "attrib",
    valueReadOverloads(
      [INT, STRING, STRING, INT],
      ([geometry, attribclass, name, elem], tag) =>
        `h.attrib(ctx.inputs, ${geometry}, ${attribclass}, ${name}, ${elem}, ${tag})`,
    ),
  );
}

/** `npoints`, `nprimitives`, `nvertices`. */
function countEntries(): FunctionEntry[] {
  return [
    ["npoints", "point"],
    ["nprimitives", "primitive"],
    ["nvertices", "vertex"],
  ].map(([name, elementClass]) =>
    intEntry(
      name as string,
      [],
      ([geometry]) => `h.geocount(ctx.inputs, ${geometry}, ${JSON.stringify(elementClass)})`,
    ),
  );
}

/**
 * `hasattrib`, `attribtype`, `attribsize` (geometry, attribclass, name) and their
 * per-class forms (`haspointattrib(geometry, name)`, `primattribtype`, …).
 */
function attribInfoEntries(): FunctionEntry[] {
  const entries: FunctionEntry[] = [];
  const classes = ["point", "prim", "vertex", "detail"];
  for (const helper of ["hasattrib", "attribtype", "attribsize"]) {
    entries.push(
      intEntry(
        helper,
        [STRING, STRING],
        ([geometry, attribclass, name]) => `h.${helper}(ctx.inputs, ${geometry}, ${attribclass}, ${name})`,
      ),
    );
    for (const attribclass of classes) {
      const name = helper === "hasattrib" ? `has${attribclass}attrib` : `${attribclass}${helper}`;
      entries.push(
        intEntry(
          name,
          [STRING],
          ([geometry, attribute]) =>
            `h.${helper}(ctx.inputs, ${geometry}, ${JSON.stringify(attribclass)}, ${attribute})`,
        ),
      );
    }
  }
  return entries;
}

export function attribFunctions(): FunctionEntry[] {
  return [
    attributeReadEntry("prim", "primitive"),
    vertexEntry(),
    detailEntry(),
    attribEntry(),
    ...countEntries(),
    ...attribInfoEntries(),
  ];
}
