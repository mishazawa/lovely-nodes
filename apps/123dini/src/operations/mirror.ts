// Mirror: a reflected copy of the geometry (or a primitive group) across a plane, the
// original kept, the seam fused, the copy facing out and its N reflected
// (geometry layer's mirrorGeometry).
import { emptyGeometry, isEveryElement, mirrorGeometry, patternMask } from "../geometry/index.js";
import { numberParm, stringParm, toggleParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

/** Direction X, Y, Z, defaulting to +X as in Houdini: the plane is YZ. */
const directionParms: ParmDeclaration[] = vectorParms("dir", "Direction", 0, "The mirror plane's normal; only its direction counts, not its length.", [-1, 1]).map(
  (parm) => (parm.name === "dirx" ? { ...parm, default: 1 } : parm),
);

export const mirrorDeclaration: OperationDeclaration = {
  name: "mirror",
  selector: { parm: "group", classes: ["primitive"] },
  label: "Mirror",
  description: "Adds a mirrored copy of the geometry across a plane, facing out like the original, with the seam fused.",
  aliases: ["symmetry"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry to mirror." }],
  parms: [
    groupParm("Primitives to mirror: a pattern, empty for all. The rest of the input is kept as it is."),
    ...vectorParms("origin", "Origin", 0, "A point on the mirror plane."),
    ...directionParms,
    { name: "dist", label: "Distance", kind: "float", default: 0, range: [-5, 5], help: "Moves the plane from the origin along the direction." },
    { name: "keepOriginal", label: "Keep Original", kind: "toggle", default: true, help: "Keep the input and add the copy after it; off: only the copy." },
    { name: "consolidatepts", label: "Consolidate Seam", kind: "toggle", default: true, help: "Fuse points of the original and the copy that meet on the plane." },
    { name: "consolidatetol", label: "Seam Tolerance", kind: "float", default: 0.001, range: [0, 0.1], help: "How close to the plane, and to each other, seam points must be to fuse." },
    { name: "createoutputgroup", label: "Create Output Group", kind: "toggle", default: false, help: "Put the copy's primitives in a primitive group." },
    { name: "outputgroup", label: "Output Group", kind: "string", default: "mirrored", help: "The name of that group." },
  ],
};

export const mirror: Operation = {
  declaration: mirrorDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const pattern = groupPattern(parms);
    const primitives = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    const direction = vectorParm(parms, "dir", 0);
    const geometry = mirrorGeometry(input, {
      origin: vectorParm(parms, "origin", 0),
      direction,
      distance: numberParm(parms, "dist", 0),
      ...(primitives === undefined ? {} : { primitives }),
      keepOriginal: toggleParm(parms, "keepOriginal", true),
      ...(toggleParm(parms, "consolidatepts", true) ? { consolidateTolerance: Math.max(0, numberParm(parms, "consolidatetol", 0.001)) } : {}),
      outputGroup: toggleParm(parms, "createoutputgroup", false) ? stringParm(parms, "outputgroup", "mirrored") : "",
    });
    const problems = direction.every((value) => value === 0) ? [{ severity: "warning" as const, message: "the direction is zero, so nothing is mirrored" }] : [];
    return { geometry, problems, log: [] };
  },
};
