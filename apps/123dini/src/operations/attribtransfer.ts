// Attribute Transfer: point attributes of the second input copied onto the nearest
// points of the first, as Houdini's (points only for now; primitives, vertices and the
// detail later).
import { emptyGeometry, transferPointAttributes } from "../geometry/index.js";
import { numberParm, stringParm, toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";

export const attribTransferDeclaration: OperationDeclaration = {
  name: "attribtransfer",
  label: "Attribute Transfer",
  description: "Copies point attributes from the second input onto the nearest points of the first, blending neighbours within Blend Width.",
  aliases: ["transfer"],
  inputs: [
    { label: "Geometry", required: true, help: "The geometry that gets the attributes." },
    { label: "Source", required: true, help: "The geometry whose point attributes are copied." },
  ],
  parms: [
    { name: "pointattriblist", label: "Points", kind: "string", default: "*", help: "Which point attributes to transfer: names and globs separated by spaces, `^` to exclude. P is never transferred." },
    { name: "thresholddist", label: "Distance Threshold", kind: "toggle", default: true, help: "Only use source points within Distance." },
    { name: "threshold", label: "Distance", kind: "float", default: 10, range: [0, 10], help: "How far a source point may be. Points with none this near keep their value." },
    { name: "blendwidth", label: "Blend Width", kind: "float", default: 0, range: [0, 1], help: "Source points up to this much farther than the nearest also count, weighted down with the extra distance. 0 takes the nearest only. Integers and strings always take the nearest." },
  ],
};

export const attribTransfer: Operation = {
  declaration: attribTransferDeclaration,
  run(inputs, parms) {
    const destination = inputs[0];
    const source = inputs[1];
    if (destination === undefined || source === undefined) {
      return { geometry: destination ?? emptyGeometry(), problems: [{ severity: "error", message: "both inputs must be connected" }], log: [] };
    }
    const geometry = transferPointAttributes(destination, source, {
      names: stringParm(parms, "pointattriblist", "*"),
      maxDistance: toggleParm(parms, "thresholddist", true) ? Math.max(0, numberParm(parms, "threshold", 10)) : Infinity,
      blendWidth: Math.max(0, numberParm(parms, "blendwidth", 0)),
    });
    return { geometry, problems: [], log: [] };
  },
};
