// Divide: splits polygons into convex pieces of at most Maximum Edges sides; with 3,
// the default, it triangulates (geometry layer's dividePolygons).
import { dividePolygons, emptyGeometry, isEveryElement, patternMask } from "../geometry/index.js";
import { numberParm, toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

export const divideDeclaration: OperationDeclaration = {
  name: "divide",
  selector: { parm: "group", classes: ["primitive"] },
  label: "Divide",
  description: "Splits polygons into convex pieces of at most a number of sides; with 3 it triangulates.",
  aliases: ["triangulate"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry whose polygons are divided; open polylines pass through." }],
  parms: [
    groupParm("Primitives to divide: a pattern, empty for all."),
    { name: "convex", label: "Convex Polygons", kind: "toggle", default: true, help: "Split polygons into convex pieces. Off: the geometry passes through." },
    { name: "numedges", label: "Maximum Edges", kind: "int", default: 3, range: [3, 20], help: "The most sides a piece may have, at least 3. A convex polygon with no more sides stays as it is." },
  ],
};

export const divide: Operation = {
  declaration: divideDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    if (!toggleParm(parms, "convex", true)) return { geometry: input, problems: [], log: [] };
    const pattern = groupPattern(parms);
    const primitives = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    const geometry = dividePolygons(input, { maxEdges: numberParm(parms, "numedges", 3), ...(primitives === undefined ? {} : { primitives }) });
    return { geometry, problems: [], log: [] };
  },
};
