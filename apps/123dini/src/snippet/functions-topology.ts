// Library entries: topology queries, walking the mesh of an input between
// primitives, vertices and points (SideFX `primpoints`, `pointprims`,
// `vertexpoint`, `neighbours`, …). Helpers in runtime-topology.ts; the lists they
// need are built once per run and input. Like `point`, the geometry argument is
// an input number and the input is read as it came in. Not in the table of parm
// expressions.
import type { FunctionEntry } from "./functions.js";
import { INT, arrayOf, type Type } from "./types.js";

const INT_ARRAY = arrayOf(INT);

/** `<returns> name(int geometry; int … )`, calling `h.name(ctx.topology, …)`. */
export function topologyEntry(name: string, params: readonly Type[], returns: Type): FunctionEntry {
  return {
    name,
    overloads: [{ params: [INT, ...params], returns, emit: (args) => `h.${name}(ctx.topology, ${args.join(", ")})` }],
  };
}

export function topologyFunctions(): FunctionEntry[] {
  return [
    topologyEntry("primpoints", [INT], INT_ARRAY),
    topologyEntry("primvertices", [INT], INT_ARRAY),
    topologyEntry("primvertexcount", [INT], INT),
    topologyEntry("pointprims", [INT], INT_ARRAY),
    topologyEntry("pointvertices", [INT], INT_ARRAY),
    topologyEntry("vertexpoint", [INT], INT),
    topologyEntry("vertexprim", [INT], INT),
    topologyEntry("vertexprimindex", [INT], INT),
    topologyEntry("vertexindex", [INT, INT], INT),
    topologyEntry("primpoint", [INT, INT], INT),
    topologyEntry("neighbours", [INT], INT_ARRAY),
    topologyEntry("neighbourcount", [INT], INT),
    topologyEntry("neighbour", [INT, INT], INT),
  ];
}
