// Library entries: half-edges (SideFX `vex/halfedges`). A half-edge is a linear
// vertex number; helpers in runtime-hedge.ts over the half-edge index of the
// geometry layer, built once per run and input. Every function takes an input
// number and returns an int. Not in the table of parm expressions.
import type { FunctionEntry } from "./functions.js";
import { topologyEntry } from "./functions-topology.js";
import { INT } from "./types.js";

/** `int name(int geometry; int hedge)`. */
function hedgeEntry(name: string): FunctionEntry {
  return topologyEntry(name, [INT], INT);
}

export function hedgeFunctions(): FunctionEntry[] {
  return [
    topologyEntry("pointhedge", [INT], INT),
    topologyEntry("pointhedge", [INT, INT], INT),
    topologyEntry("primhedge", [INT], INT),
    topologyEntry("vertexhedge", [INT], INT),
    hedgeEntry("hedge_next"),
    hedgeEntry("hedge_prev"),
    hedgeEntry("hedge_nextequiv"),
    topologyEntry("hedge_isequiv", [INT, INT], INT),
    hedgeEntry("hedge_equivcount"),
    hedgeEntry("hedge_srcpoint"),
    hedgeEntry("hedge_dstpoint"),
    hedgeEntry("hedge_srcvertex"),
    hedgeEntry("hedge_dstvertex"),
    hedgeEntry("hedge_presrcpoint"),
    hedgeEntry("hedge_postdstpoint"),
    hedgeEntry("hedge_prim"),
    hedgeEntry("hedge_primary"),
    hedgeEntry("hedge_isprimary"),
    hedgeEntry("hedge_isvalid"),
  ];
}
