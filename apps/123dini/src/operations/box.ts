// Box: a closed box of six quads with shared corners.
import { polygonGeometry } from "../geometry/index.js";
import { cleanResult, numberParm, vectorParm, vectorParms, type Operation, type OperationDeclaration } from "./declaration.js";

export const boxDeclaration: OperationDeclaration = {
  name: "box",
  label: "Box",
  description: "Creates a box: 8 points shared by 6 four-sided polygons, each facing outward.",
  aliases: ["cube"],
  inputs: [],
  parms: [
    ...vectorParms("size", "Size", 1, "The box's extent along each axis before the uniform scale.", [0, 10]),
    ...vectorParms("t", "Center", 0, "Where the middle of the box is."),
    { name: "scale", label: "Uniform Scale", kind: "float", default: 1, range: [0, 10], help: "Multiplies every size." },
  ],
};

/** Faces as corner indices; corner i has the sign of x, y, z from bits 0, 1, 2 (set = +). Counter-clockwise from outside. */
const FACES: readonly (readonly number[])[] = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
];

export const box: Operation = {
  declaration: boxDeclaration,
  run(_inputs, parms) {
    const uniform = numberParm(parms, "scale", 1);
    const [sx, sy, sz] = vectorParm(parms, "size", 1);
    const [cx, cy, cz] = vectorParm(parms, "t", 0);
    const half = [(sx * uniform) / 2, (sy * uniform) / 2, (sz * uniform) / 2] as const;

    const positions = new Float32Array(24);
    for (let corner = 0; corner < 8; corner++) {
      positions[corner * 3] = cx + (corner & 1 ? half[0] : -half[0]);
      positions[corner * 3 + 1] = cy + (corner & 2 ? half[1] : -half[1]);
      positions[corner * 3 + 2] = cz + (corner & 4 ? half[2] : -half[2]);
    }
    const vertexPoint = new Int32Array(FACES.flat());
    const primStart = new Int32Array([0, 4, 8, 12, 16, 20, 24]);
    return cleanResult(polygonGeometry(positions, vertexPoint, primStart));
  },
};
