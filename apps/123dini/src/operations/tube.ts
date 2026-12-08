// Tube: rings of quads around an axis, from a bottom radius to a top radius, with
// optional end caps. Every face faces out.
import { cleanResult, menuToken, numberParm, toggleParm, vectorParm, vectorParms, type Operation, type OperationDeclaration } from "./declaration.js";
import { addPoint, axisOrientParm, countParm, shapeBuilder, shapeGeometry, turnForAxis } from "./shapes.js";

export const tubeDeclaration: OperationDeclaration = {
  name: "tube",
  label: "Tube",
  description: "Creates a tube of four-sided polygons around an axis, open or with end caps; different radii make a cone.",
  aliases: ["cylinder", "cone"],
  inputs: [],
  parms: [
    // houdini-check: which of Houdini's two radii is the top one.
    { name: "rad1", label: "Top Radius", kind: "float", default: 1, range: [0, 10], help: "The radius at the top end." },
    { name: "rad2", label: "Bottom Radius", kind: "float", default: 1, range: [0, 10], help: "The radius at the bottom end." },
    { name: "height", label: "Height", kind: "float", default: 1, range: [0, 10], help: "The length along the axis." },
    ...vectorParms("t", "Center", 0, "Where the middle of the tube is."),
    axisOrientParm,
    { name: "rows", label: "Rows", kind: "int", default: 2, range: [2, 50], help: "Rings of points from bottom to top, at least 2." },
    { name: "cols", label: "Columns", kind: "int", default: 12, range: [3, 100], help: "Points around each ring, at least 3." },
    { name: "cap", label: "End Caps", kind: "toggle", default: false, help: "Close each end with one polygon." },
  ],
};

const MAX_COUNT = 2000;

export const tube: Operation = {
  declaration: tubeDeclaration,
  run(_inputs, parms) {
    const rows = countParm(numberParm(parms, "rows", 2), 2, MAX_COUNT);
    const cols = countParm(numberParm(parms, "cols", 12), 3, MAX_COUNT);
    const top = numberParm(parms, "rad1", 1);
    const bottom = numberParm(parms, "rad2", 1);
    const height = numberParm(parms, "height", 1);
    const shape = shapeBuilder();
    // Ring 0 is the top.
    const rings: number[][] = [];
    for (let i = 0; i < rows; i++) {
      const s = i / (rows - 1);
      const radius = top + (bottom - top) * s;
      const y = height / 2 - height * s;
      const ring: number[] = [];
      for (let j = 0; j < cols; j++) {
        const phi = (2 * Math.PI * j) / cols;
        ring.push(addPoint(shape, radius * Math.cos(phi), y, radius * Math.sin(phi)));
      }
      rings.push(ring);
    }
    for (let i = 0; i + 1 < rows; i++) {
      const upper = rings[i] as number[];
      const lower = rings[i + 1] as number[];
      for (let j = 0; j < cols; j++) {
        const k = (j + 1) % cols;
        shape.polygons.push([upper[j] as number, upper[k] as number, lower[k] as number, lower[j] as number]);
      }
    }
    if (toggleParm(parms, "cap", false)) {
      shape.polygons.push([...(rings[0] as number[])].reverse());
      shape.polygons.push([...(rings[rows - 1] as number[])]);
    }
    return cleanResult(shapeGeometry(shape, turnForAxis(menuToken(parms, axisOrientParm)), vectorParm(parms, "t", 0)));
  },
};
