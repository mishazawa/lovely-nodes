// Transform: moves, turns and scales the input geometry.
import { composeTransform, emptyGeometry, ROTATE_ORDERS, TRANSFORM_ORDERS, transformGeometry, type RotateOrder, type TransformOrder } from "../geometry/index.js";
import {
  cleanResult,
  menuToken,
  numberParm,
  vectorParm,
  vectorParms,
  type Operation,
  type OperationDeclaration,
  type ParmDeclaration,
} from "./declaration.js";
import { groupParm, groupSelectionWithEdges, groupTypeWithEdgesParm } from "./groupParms.js";

const transformOrderParm: ParmDeclaration = {
  name: "xOrd",
  label: "Transform Order",
  kind: "menu",
  default: "srt",
  menu: TRANSFORM_ORDERS.map((order) => ({ token: order, label: order.split("").map(orderWord).join(" ") })),
  help: "The order in which scale, rotate and translate apply.",
};

const rotateOrderParm: ParmDeclaration = {
  name: "rOrd",
  label: "Rotate Order",
  kind: "menu",
  default: "xyz",
  menu: ROTATE_ORDERS.map((order) => ({ token: order, label: order.toUpperCase().split("").join(" ") })),
  help: "The order in which the rotations about X, Y and Z apply.",
};

function orderWord(letter: string): string {
  return letter === "s" ? "Scale" : letter === "r" ? "Rot" : "Trans";
}

export const xformDeclaration: OperationDeclaration = {
  name: "xform",
  selector: { parm: "group", classes: ["primitive", "point", "edge"], typeParm: "grouptype" },
  label: "Transform",
  description: "Moves, rotates and scales the input geometry about a pivot. Normals (N) turn with it.",
  aliases: ["transform", "move", "rotate", "scale"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    groupParm("Which points, primitives or edges to move (the points of the primitives or edges). Empty: everything. Names, globs, numbers and ranges, edges as `p0-1`, `^` to exclude."),
    groupTypeWithEdgesParm,
    transformOrderParm,
    rotateOrderParm,
    ...vectorParms("t", "Translate", 0, "How far to move."),
    ...vectorParms("r", "Rotate", 0, "Degrees about each axis.", [-180, 180]),
    ...vectorParms("s", "Scale", 1, "Scale along each axis; negative mirrors.", [-5, 5]),
    ...vectorParms("p", "Pivot", 0, "The point rotation and scale happen about."),
    { name: "scale", label: "Uniform Scale", kind: "float", default: 1, range: [0, 10], help: "Multiplies the scale on every axis." },
  ],
};

export const xform: Operation = {
  declaration: xformDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) {
      return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    }
    const uniform = numberParm(parms, "scale", 1);
    const s = vectorParm(parms, "s", 1);
    const matrix = composeTransform({
      translate: vectorParm(parms, "t", 0),
      rotate: vectorParm(parms, "r", 0),
      scale: [s[0] * uniform, s[1] * uniform, s[2] * uniform],
      pivot: vectorParm(parms, "p", 0),
      transformOrder: menuToken(parms, transformOrderParm) as TransformOrder,
      rotateOrder: menuToken(parms, rotateOrderParm) as RotateOrder,
    });
    return cleanResult(transformGeometry(input, matrix, groupSelectionWithEdges(input, parms)));
  },
};
