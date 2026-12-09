// PolyExtrude: pushes faces out along their normals, with an inset and a twist of
// the front and side walls in divisions, and open polylines into ribbons (geometry
// layer's polyExtrude). Front, side and back go into their own primitive groups.
import { emptyGeometry, isEveryElement, patternMask, polyExtrude } from "../geometry/index.js";
import { menuToken, numberParm, stringParm, toggleParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { groupParm, groupPattern } from "./groupParms.js";

const splitParm: ParmDeclaration = {
  name: "splittype",
  label: "Divide Into",
  kind: "menu",
  default: "components",
  menu: [
    { token: "components", label: "Connected Components" },
    { token: "elements", label: "Individual Elements" },
  ],
  help: "Connected Components: faces sharing an edge move as one piece, with walls only round its outline. Individual Elements: every face on its own.",
};

export const polyExtrudeDeclaration: OperationDeclaration = {
  name: "polyextrude",
  selector: { parm: "group", classes: ["primitive"] },
  label: "PolyExtrude",
  description: "Extrudes faces along their normals into a front with side walls, and open polylines into ribbons.",
  aliases: ["extrude"],
  inputs: [{ label: "Geometry", required: true, help: "The geometry whose faces and polylines are extruded." }],
  parms: [
    groupParm("Primitives to extrude: a pattern, empty for all. Closed polygons extrude as faces, open polylines as ribbons."),
    splitParm,
    { name: "dist", label: "Distance", kind: "float", default: 0, range: [-5, 5], help: "How far the front moves: faces along their normals, polylines along point N, else up (+Y)." },
    { name: "inset", label: "Inset", kind: "float", default: 0, range: [-1, 1], help: "Faces only: how far the front's outline moves in along the face; negative moves it out." },
    { name: "twist", label: "Twist", kind: "float", default: 0, range: [-180, 180], help: "Faces only: degrees the front turns about its piece's normal." },
    { name: "divs", label: "Divisions", kind: "int", default: 1, range: [1, 20], help: "Rings of side walls between the back and the front, at least 1." },
    { name: "outputfront", label: "Output Front", kind: "toggle", default: true, help: "Keep the extruded faces (or the moved polyline) as the front." },
    { name: "outputback", label: "Output Back", kind: "toggle", default: false, help: "Also keep a copy of the original faces (or polyline), facing the other way, so the extrusion is closed." },
    { name: "outputside", label: "Output Side", kind: "toggle", default: true, help: "Make the side walls." },
    { name: "frontgroup", label: "Front Group", kind: "string", default: "extrudeFront", help: "The primitive group of the front; empty for none." },
    { name: "sidegroup", label: "Side Group", kind: "string", default: "extrudeSide", help: "The primitive group of the side walls; empty for none." },
    { name: "backgroup", label: "Back Group", kind: "string", default: "extrudeBack", help: "The primitive group of the back, made with Output Back; empty for none." },
  ],
};

export const polyExtrudeOperation: Operation = {
  declaration: polyExtrudeDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const pattern = groupPattern(parms);
    const primitives = isEveryElement(pattern) ? undefined : patternMask(input.primitives, pattern);
    const geometry = polyExtrude(input, {
      ...(primitives === undefined ? {} : { primitives }),
      connected: menuToken(parms, splitParm) !== "elements",
      distance: numberParm(parms, "dist", 0),
      inset: numberParm(parms, "inset", 0),
      twist: numberParm(parms, "twist", 0),
      divisions: Math.min(1000, Math.max(1, Math.floor(numberParm(parms, "divs", 1)))),
      outputFront: toggleParm(parms, "outputfront", true),
      outputBack: toggleParm(parms, "outputback", false),
      outputSide: toggleParm(parms, "outputside", true),
      frontGroup: stringParm(parms, "frontgroup", "extrudeFront"),
      sideGroup: stringParm(parms, "sidegroup", "extrudeSide"),
      backGroup: stringParm(parms, "backgroup", "extrudeBack"),
    });
    return { geometry, problems: [], log: [] };
  },
};
