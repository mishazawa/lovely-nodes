// Scatter: points spread over the input's polygons, evenly by area, as Houdini's
// Scatter with Force Total Count. The input's primitives are not kept.
import { emptyGeometry, groupTableOf, isEveryElement, patternMask, scatterPoints } from "../geometry/index.js";
import { numberParm, stringParm, toggleParm, type Operation, type OperationDeclaration } from "./declaration.js";
import { groupParm } from "./groupParms.js";

export const scatterDeclaration: OperationDeclaration = {
  name: "scatter",
  label: "Scatter",
  description: "Creates points spread over the input's polygons, evenly by area. The same Global Seed gives the same points.",
  aliases: ["points", "distribute"],
  selector: { parm: "group", classes: ["primitive"] },
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    groupParm("Primitives to scatter on: a pattern, empty for all. Open polylines get none."),
    { name: "npts", label: "Total Count", kind: "int", default: 1000, range: [0, 10000], help: "How many points to make." },
    { name: "seed", label: "Global Seed", kind: "float", default: 0, range: [0, 100], help: "Another seed gives another spread." },
    { name: "sourceprim", label: "Output Source Primitive", kind: "toggle", default: false, help: "Add a point attribute `sourceprim`: the primitive each point lies on." },
  ],
};

/** Most points one Scatter makes, so a typo does not stall the browser. */
const MAX_POINTS = 1_000_000;

export const scatter: Operation = {
  declaration: scatterDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const wanted = Math.max(0, Math.floor(numberParm(parms, "npts", 1000)));
    const count = Math.min(wanted, MAX_POINTS);
    const pattern = stringParm(parms, "group", "");
    const geometry = scatterPoints(input, {
      count,
      seed: numberParm(parms, "seed", 0),
      sourcePrim: toggleParm(parms, "sourceprim", false),
      ...(isEveryElement(pattern) ? {} : { primitives: patternMask(groupTableOf(input, "primitive"), pattern) }),
    });
    const problems = [];
    if (wanted > MAX_POINTS) problems.push({ severity: "warning" as const, message: `at most ${MAX_POINTS} points are made` });
    if (count > 0 && geometry.points.count === 0) problems.push({ severity: "warning" as const, message: "there are no polygons with area to scatter on" });
    return { geometry, problems, log: [] };
  },
};
