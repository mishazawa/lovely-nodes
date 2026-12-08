// Subdivide: Catmull-Clark subdivision of closed polygons, Depth levels deep
// (geometry layer's subdivide).
import { emptyGeometry, isEveryElement, patternMask, subdivide as subdivideGeometry } from "../geometry/index.js";
import { menuToken, numberParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

/** Deepest level we build: each level has four times the faces. */
const MAX_DEPTH = 6;

const boundaryParm: ParmDeclaration = {
  name: "vtxboundary",
  label: "Boundary",
  kind: "menu",
  default: "edgecorner",
  menu: [
    { token: "edgecorner", label: "Edges and Corners" },
    { token: "edge", label: "Edges Only" },
  ],
  help: "On an open surface the border stays a smooth curve through its points' neighbours. Edges and Corners also keeps a point of a single face where it is; Edges Only rounds it off.",
};

export const subdivideDeclaration: OperationDeclaration = {
  name: "subdivide",
  selector: { parm: "group", classes: ["primitive"] },
  label: "Subdivide",
  description: "Smooths polygons by Catmull-Clark subdivision: each level splits every face into quads and rounds the shape.",
  aliases: ["catmull", "smooth"],
  inputs: [{ label: "Geometry", required: true, help: "The polygons to subdivide." }],
  parms: [
    groupParm("Faces to subdivide: a pattern, empty for all. Points of other primitives stay where they are."),
    { name: "iterations", label: "Depth", kind: "int", default: 1, range: [0, MAX_DEPTH], help: `How many levels of subdivision, at most ${MAX_DEPTH}; each has four times the faces.` },
    boundaryParm,
  ],
};

export const subdivide: Operation = {
  declaration: subdivideDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const pattern = groupPattern(parms);
    const primitives = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    const asked = Math.floor(numberParm(parms, "iterations", 1));
    const depth = Math.min(MAX_DEPTH, Math.max(0, Number.isFinite(asked) ? asked : 0));
    const geometry = subdivideGeometry(input, {
      depth,
      boundary: menuToken(parms, boundaryParm) === "edge" ? "edgesOnly" : "edgesAndCorners",
      ...(primitives === undefined ? {} : { primitives }),
    });
    const problems = asked > MAX_DEPTH ? [{ severity: "warning" as const, message: `Depth is limited to ${MAX_DEPTH}` }] : [];
    return { geometry, problems, log: [] };
  },
};
