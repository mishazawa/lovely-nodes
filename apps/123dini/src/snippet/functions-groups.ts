// Library entries: group membership of any element. Reads (`inpointgroup`,
// `expandpointgroup`, `npointsgroup` and their families) see the inputs as they
// came in (runtime-groups.ts has the pattern syntax); sets (`setpointgroup`, …)
// queue an edit applied after the last element (runtime-edits.ts, run-edits.ts).
// Not in the table of parm expressions.
import type { GroupClass } from "../geometry/index.js";
import type { FunctionEntry, Overload } from "./functions.js";
import { INT, STRING, arrayOf } from "./types.js";

const CLASSES: readonly { readonly suffix: string; readonly groupClass: GroupClass; readonly count: string }[] = [
  { suffix: "point", groupClass: "point", count: "npointsgroup" },
  { suffix: "prim", groupClass: "primitive", count: "nprimitivesgroup" },
  { suffix: "vertex", groupClass: "vertex", count: "nverticesgroup" },
];

/** `int inpointgroup(int geometry; string groupname; int ptnum)`; for vertices the number is linear. */
function inEntry(name: string, groupClass: GroupClass): FunctionEntry {
  return {
    name,
    overloads: [
      {
        params: [INT, STRING, INT],
        returns: INT,
        emit: ([geo, group, element]) => `h.ingroup(ctx.inputs, ${geo}, ${JSON.stringify(groupClass)}, ${group}, ${element})`,
      },
    ],
  };
}

/** `int[] expandpointgroup(int geometry; string groupname)`: the numbers a group pattern selects. */
function expandEntry(name: string, groupClass: GroupClass): FunctionEntry {
  return {
    name,
    overloads: [
      {
        params: [INT, STRING],
        returns: arrayOf(INT),
        emit: ([geo, pattern]) => `h.expandgroup(ctx.inputs, ${geo}, ${JSON.stringify(groupClass)}, ${pattern})`,
      },
    ],
  };
}

/** `int npointsgroup(int geometry; string groupname)`: how many elements a group pattern selects. */
function countEntry(name: string, groupClass: GroupClass): FunctionEntry {
  return {
    name,
    overloads: [
      {
        params: [INT, STRING],
        returns: INT,
        emit: ([geo, pattern]) => `h.ngroup(ctx.inputs, ${geo}, ${JSON.stringify(groupClass)}, ${pattern})`,
      },
    ],
  };
}

/**
 * `int setpointgroup(int geohandle; string name; int point_num; int value; string mode = "set")`;
 * `setvertexgroup` takes `prim_num, vertex_num` (prim_num -1: a linear vertex number).
 */
function setEntry(name: string, groupClass: GroupClass): FunctionEntry {
  const cls = JSON.stringify(groupClass);
  const overloads: Overload[] =
    groupClass === "vertex"
      ? [
          {
            params: [INT, STRING, INT, INT, INT],
            returns: INT,
            emit: ([geo, group, prim, vertex, value]) => `h.setgroup(ctx.edits, ${geo}, ${cls}, ${group}, ${prim}, ${vertex}, ${value}, "set")`,
          },
          {
            params: [INT, STRING, INT, INT, INT, STRING],
            returns: INT,
            emit: ([geo, group, prim, vertex, value, mode]) => `h.setgroup(ctx.edits, ${geo}, ${cls}, ${group}, ${prim}, ${vertex}, ${value}, ${mode})`,
          },
        ]
      : [
          {
            params: [INT, STRING, INT, INT],
            returns: INT,
            emit: ([geo, group, element, value]) => `h.setgroup(ctx.edits, ${geo}, ${cls}, ${group}, ${element}, -1, ${value}, "set")`,
          },
          {
            params: [INT, STRING, INT, INT, STRING],
            returns: INT,
            emit: ([geo, group, element, value, mode]) => `h.setgroup(ctx.edits, ${geo}, ${cls}, ${group}, ${element}, -1, ${value}, ${mode})`,
          },
        ];
  return { name, overloads };
}

export function groupFunctions(): FunctionEntry[] {
  return CLASSES.flatMap(({ suffix, groupClass, count }) => [
    inEntry(`in${suffix}group`, groupClass),
    setEntry(`set${suffix}group`, groupClass),
    expandEntry(`expand${suffix}group`, groupClass),
    countEntry(count, groupClass),
  ]);
}
