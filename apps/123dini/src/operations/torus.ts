// Torus: a ring of quads, every one facing out, wrapping in both directions.
import { cleanResult, menuToken, numberParm, vectorParm, vectorParms, type Operation, type OperationDeclaration } from "./declaration.js";
import { addPoint, axisOrientParm, countParm, shapeBuilder, shapeGeometry, turnForAxis } from "./shapes.js";

export const torusDeclaration: OperationDeclaration = {
  name: "torus",
  label: "Torus",
  description: "Creates a torus of four-sided polygons around an axis.",
  aliases: ["donut", "ring"],
  inputs: [],
  parms: [
    { name: "rad1", label: "Major Radius", kind: "float", default: 1, range: [0, 10], help: "From the axis to the middle of the tube." },
    { name: "rad2", label: "Minor Radius", kind: "float", default: 0.5, range: [0, 10], help: "The radius of the tube itself." },
    ...vectorParms("t", "Center", 0, "Where the middle of the torus is."),
    axisOrientParm,
    { name: "rows", label: "Rows", kind: "int", default: 12, range: [3, 100], help: "Points around the tube, at least 3." },
    { name: "cols", label: "Columns", kind: "int", default: 24, range: [3, 100], help: "Points around the axis, at least 3." },
  ],
};

const MAX_COUNT = 2000;

export const torus: Operation = {
  declaration: torusDeclaration,
  run(_inputs, parms) {
    const rows = countParm(numberParm(parms, "rows", 12), 3, MAX_COUNT);
    const cols = countParm(numberParm(parms, "cols", 24), 3, MAX_COUNT);
    const major = numberParm(parms, "rad1", 1);
    const minor = numberParm(parms, "rad2", 0.5);
    const shape = shapeBuilder();
    const index = (i: number, j: number) => (i % rows) * cols + (j % cols);
    for (let i = 0; i < rows; i++) {
      const u = (2 * Math.PI * i) / rows;
      for (let j = 0; j < cols; j++) {
        const v = (2 * Math.PI * j) / cols;
        const r = major + minor * Math.cos(u);
        addPoint(shape, r * Math.cos(v), minor * Math.sin(u), r * Math.sin(v));
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) shape.polygons.push([index(i, j), index(i + 1, j), index(i + 1, j + 1), index(i, j + 1)]);
    }
    return cleanResult(shapeGeometry(shape, turnForAxis(menuToken(parms, axisOrientParm)), vectorParm(parms, "t", 0)));
  },
};
