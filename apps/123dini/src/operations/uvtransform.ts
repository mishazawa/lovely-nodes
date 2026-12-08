// UV Transform (ADR 0025): moves, turns and scales uv as Transform does positions, on
// whichever `uv` the input has (vertex, else point), keeping its class. A group of
// points or primitives picks the vertices (or points) whose uv moves.
import { composeTransform, emptyGeometry, getAttribute, ROTATE_ORDERS, TRANSFORM_ORDERS, transformPositions, withAttribute, type FloatAttribute, type RotateOrder, type TransformOrder } from "../geometry/index.js";
import { cleanResult, menuToken, numberParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { groupParm, groupSelection, groupTypeParm } from "./groupParms.js";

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
  help: "The order in which the rotations about X, Y and Z apply; turning uv in its plane is Rotate Z.",
};

function orderWord(letter: string): string {
  return letter === "s" ? "Scale" : letter === "r" ? "Rot" : "Trans";
}

export const uvTransformDeclaration: OperationDeclaration = {
  name: "uvtransform",
  selector: { parm: "group", classes: ["primitive", "point"], typeParm: "grouptype" },
  label: "UV Transform",
  description: "Moves, rotates and scales uv about a pivot, as Transform does positions. Works on the vertex uv, else the point uv.",
  aliases: ["uv", "uvxform"],
  inputs: [{ label: "Geometry", required: true, help: "Geometry with a uv attribute (vertex or point)." }],
  parms: [
    groupParm("Which points or primitives' uv moves (the vertices on them). Empty: all."),
    groupTypeParm,
    transformOrderParm,
    rotateOrderParm,
    ...vectorParms("t", "Translate", 0, "How far to move in uv."),
    ...vectorParms("r", "Rotate", 0, "Degrees about each axis; Z turns uv in its plane.", [-180, 180]),
    ...vectorParms("s", "Scale", 1, "Scale along each axis; negative mirrors.", [-5, 5]),
    ...vectorParms("p", "Pivot", 0, "The uv rotation and scale happen about; (0.5, 0.5) is the middle of the 0..1 square."),
    { name: "scale", label: "Uniform Scale", kind: "float", default: 1, range: [0, 10], help: "Multiplies the scale on every axis." },
  ],
};

export const uvTransform: Operation = {
  declaration: uvTransformDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const vertexUv = floatVector(getAttribute(input, "vertex", "uv"));
    const pointUv = vertexUv === undefined ? floatVector(getAttribute(input, "point", "uv")) : undefined;
    const uv = vertexUv ?? pointUv;
    if (uv === undefined) return { geometry: input, problems: [{ severity: "warning", message: "the input has no vector uv: add one with UV Project" }], log: [] };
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
    const selection = groupSelection(input, parms);
    const elementClass = vertexUv !== undefined ? "vertex" : "point";
    const only = selection === undefined ? undefined : elementClass === "vertex" ? selection.vertices : selection.points;
    return cleanResult(withAttribute(input, elementClass, "uv", transformPositions(uv, matrix, only)));
  },
};

/** The attribute when it is a `vector` (three floats a row), the type `transformPositions` moves. */
function floatVector(attribute: ReturnType<typeof getAttribute>): FloatAttribute | undefined {
  return attribute !== undefined && attribute.type === "vector" ? attribute : undefined;
}
