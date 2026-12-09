// Fuse: points closer than the snap distance become one (geometry layer's fusePoints).
import { emptyGeometry, fusePoints, isEveryElement, patternMask } from "../geometry/index.js";
import { numberParm, toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

export const fuseDeclaration: OperationDeclaration = {
  name: "fuse",
  selector: { parm: "group", classes: ["point"] },
  label: "Fuse",
  description: "Merges points closer than a distance into one, at their average position, and cleans up what that leaves behind.",
  aliases: ["consolidate", "weld"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry whose near points are fused." }],
  parms: [
    groupParm("Points that may fuse: a pattern, empty for all."),
    { name: "dist", label: "Snap Distance", kind: "float", default: 0.001, range: [0, 1], help: "Points this close or closer fuse, chains of them too. The kept point is the lowest-numbered one, with its attributes." },
    {
      name: "deldegen",
      label: "Remove Degenerate Primitives",
      kind: "toggle",
      default: true,
      help: "Remove polygons left with fewer than 3 corners and polylines with fewer than 2. Repeated vertices are always removed.",
    },
  ],
};

export const fuse: Operation = {
  declaration: fuseDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const pattern = groupPattern(parms);
    const points = isEveryElement(pattern) ? undefined : patternMask(input.points, pattern);
    const { geometry } = fusePoints(input, {
      distance: Math.max(0, numberParm(parms, "dist", 0.001)),
      removeDegenerate: toggleParm(parms, "deldegen", true),
      ...(points === undefined ? {} : { points }),
    });
    return { geometry, problems: [], log: [] };
  },
};
