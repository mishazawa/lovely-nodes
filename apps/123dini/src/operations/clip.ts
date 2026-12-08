// Clip: cuts polygons and polylines by a plane and keeps the part above it, below it,
// or both (geometry layer's clipGeometry).
import { clipGeometry, emptyGeometry, isEveryElement, patternMask, type ClipKeep } from "../geometry/index.js";
import { menuToken, numberParm, stringParm, toggleParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

const keepParm: ParmDeclaration = {
  name: "clipop",
  label: "Keep",
  kind: "menu",
  default: "above",
  menu: [
    { token: "above", label: "Primitives Above the Plane" },
    { token: "below", label: "Primitives Below the Plane" },
    { token: "both", label: "All Primitives" },
  ],
  help: "Which part to keep. Above is the side the direction points to; All splits the primitives on the plane and keeps both sides.",
};

/** Direction X, Y, Z, defaulting to +Y (houdini-check: the default direction). */
const directionParms: ParmDeclaration[] = vectorParms("dir", "Direction", 0, "The plane's normal, pointing to the side called above; only its direction counts.", [-1, 1]).map(
  (parm) => (parm.name === "diry" ? { ...parm, default: 1 } : parm),
);

export const clipDeclaration: OperationDeclaration = {
  name: "clip",
  selector: { parm: "group", classes: ["primitive"] },
  label: "Clip",
  description: "Cuts polygons and polylines by a plane and keeps the part above it, below it, or both.",
  aliases: ["cut", "slice"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry to clip." }],
  parms: [
    groupParm("Primitives to clip: a pattern, empty for all. The others are kept whole."),
    keepParm,
    ...vectorParms("origin", "Origin", 0, "A point on the plane."),
    ...directionParms,
    { name: "dist", label: "Distance", kind: "float", default: 0, range: [-5, 5], help: "Moves the plane from the origin along the direction." },
    { name: "creategroups", label: "Create Groups", kind: "toggle", default: false, help: "Put the kept pieces in primitive groups by side." },
    { name: "abovegroup", label: "Above Group", kind: "string", default: "above", help: "The group of the pieces above the plane." },
    { name: "belowgroup", label: "Below Group", kind: "string", default: "below", help: "The group of the pieces below the plane." },
  ],
};

export const clip: Operation = {
  declaration: clipDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const pattern = groupPattern(parms);
    const primitives = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    const direction = vectorParm(parms, "dir", 0);
    const groups = toggleParm(parms, "creategroups", false);
    const geometry = clipGeometry(input, {
      origin: vectorParm(parms, "origin", 0),
      direction,
      distance: numberParm(parms, "dist", 0),
      keep: menuToken(parms, keepParm) as ClipKeep,
      ...(primitives === undefined ? {} : { primitives }),
      aboveGroup: groups ? stringParm(parms, "abovegroup", "above") : "",
      belowGroup: groups ? stringParm(parms, "belowgroup", "below") : "",
    });
    const problems = direction.every((value) => value === 0) ? [{ severity: "warning" as const, message: "the direction is zero, so nothing is clipped" }] : [];
    return { geometry, problems, log: [] };
  },
};
