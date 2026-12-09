// Box: a closed box of six quads with shared corners.
import { boxGeometry } from "../geometry/index.js";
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

export const box: Operation = {
  declaration: boxDeclaration,
  run(_inputs, parms) {
    const uniform = numberParm(parms, "scale", 1);
    const [sx, sy, sz] = vectorParm(parms, "size", 1);
    const [cx, cy, cz] = vectorParm(parms, "t", 0);
    const half = [(sx * uniform) / 2, (sy * uniform) / 2, (sz * uniform) / 2] as const;

    return cleanResult(boxGeometry([cx - half[0], cy - half[1], cz - half[2]], [cx + half[0], cy + half[1], cz + half[2]]));
  },
};
