// UV Project (ADR 0025): vertex uv by a planar, cylindrical, spherical or box projection
// through a frame placed by Translate, Rotate and Scale. Writes vertex `uv` and drops a
// point `uv`; primitives outside the group keep the uv they had.
import {
  createAttribute,
  emptyGeometry,
  getAttribute,
  isEveryElement,
  patternMask,
  projectUvs,
  ROTATE_ORDERS,
  vertexUvBase,
  withAttribute,
  withoutAttribute,
  type Geometry,
  type RotateOrder,
  type UvProjection,
} from "../geometry/index.js";
import { cleanResult, menuToken, toggleParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

const projectionParm: ParmDeclaration = {
  name: "projection",
  label: "Projection",
  kind: "menu",
  default: "planar",
  menu: [
    { token: "planar", label: "Planar" },
    { token: "cylindrical", label: "Cylindrical" },
    { token: "spherical", label: "Spherical" },
    { token: "box", label: "Box" },
  ],
  help: "Planar looks down the frame's Z; Cylindrical and Spherical wrap around its Y; Box projects each polygon along the frame axis its normal is closest to.",
};

const rotateOrderParm: ParmDeclaration = {
  name: "rOrd",
  label: "Rotate Order",
  kind: "menu",
  default: "xyz",
  menu: ROTATE_ORDERS.map((order) => ({ token: order, label: order.toUpperCase().split("").join(" ") })),
  help: "The order in which the frame's rotations about X, Y and Z apply.",
};

export const uvProjectDeclaration: OperationDeclaration = {
  name: "uvproject",
  selector: { parm: "group", classes: ["primitive"] },
  label: "UV Project",
  description: "Gives vertices a uv by projecting their points through a frame: planar, cylindrical, spherical or box. Writes vertex uv; a point uv is removed.",
  aliases: ["uv", "uvtexture", "projection", "texture"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry to give uv." }],
  parms: [
    groupParm("Primitives to project: a pattern, empty for all. The others keep the uv they had."),
    projectionParm,
    ...vectorParms("t", "Translate", 0, "The frame's centre: a point here lands on uv (0.5, 0.5)."),
    rotateOrderParm,
    ...vectorParms("r", "Rotate", 0, "Degrees the frame turns about each axis.", [-180, 180]),
    ...vectorParms("s", "Scale", 1, "The size of the projection along the frame's X, Y and Z: one tile of uv spans this far. Zero counts as 1.", [0, 10]),
    { name: "fixseams", label: "Fix Seams", kind: "toggle", default: true, help: "Cylindrical and Spherical: a polygon crossing the seam gets whole uv instead of stretching across the map." },
  ],
};

export const uvProject: Operation = {
  declaration: uvProjectDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const pattern = groupPattern(parms);
    const primitives = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    const values = projectUvs(
      input,
      {
        projection: menuToken(parms, projectionParm) as UvProjection,
        frame: { center: vectorParm(parms, "t", 0), rotate: vectorParm(parms, "r", 0), rotateOrder: menuToken(parms, rotateOrderParm) as RotateOrder, size: vectorParm(parms, "s", 1) },
        fixSeams: toggleParm(parms, "fixseams", true),
        ...(primitives === undefined ? {} : { primitives }),
      },
      vertexUvBase(input),
    );
    return cleanResult(withVertexUv(input, values));
  },
};

/** `geometry` with vertex `uv` set to `values` (three floats per vertex) and no point `uv` (ADR 0025). */
export function withVertexUv(geometry: Geometry, values: Float32Array): Geometry {
  const withUv = withAttribute(geometry, "vertex", "uv", { ...createAttribute("vector", 0), values });
  return getAttribute(withUv, "point", "uv") === undefined ? withUv : withoutAttribute(withUv, "point", "uv");
}
