// Bound: a box round the input (or a group of it), with padding, as Houdini's Bound
// with Bounding Type Box.
import { boxGeometry, emptyGeometry, pointBounds } from "../geometry/index.js";
import { cleanResult, vectorParm, vectorParms, type Operation, type OperationDeclaration } from "./declaration.js";
import { groupParm, groupSelection, groupTypeParm } from "./groupParms.js";

export const boundDeclaration: OperationDeclaration = {
  name: "bound",
  label: "Bound",
  description: "Creates the axis-aligned bounding box of the input, or of a group of it, as a box of six quads, grown by Lower and Upper Padding.",
  aliases: ["bbox", "boundingbox"],
  selector: { parm: "group", classes: ["primitive", "point"], typeParm: "grouptype" },
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    groupParm("Which points or primitives to bound (the points of the primitives). Empty: everything."),
    groupTypeParm,
    ...vectorParms("minpad", "Lower Padding", 0, "How far to move the low corner out along each axis."),
    ...vectorParms("maxpad", "Upper Padding", 0, "How far to move the high corner out along each axis."),
  ],
};

export const bound: Operation = {
  declaration: boundDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const bounds = pointBounds(input, groupSelection(input, parms)?.points);
    if (bounds === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "warning", message: "there are no points to bound" }], log: [] };
    const low = vectorParm(parms, "minpad", 0);
    const high = vectorParm(parms, "maxpad", 0);
    return cleanResult(
      boxGeometry([bounds.min[0] - low[0], bounds.min[1] - low[1], bounds.min[2] - low[2]], [bounds.max[0] + high[0], bounds.max[1] + high[1], bounds.max[2] + high[2]]),
    );
  },
};
