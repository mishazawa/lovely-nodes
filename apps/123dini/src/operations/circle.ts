// Circle: one polygon around a centre in a plane, or an arc of it: open (a
// polyline) or sliced (a closed wedge through the centre).
import { cleanResult, menuToken, numberParm, vectorParm, vectorParms, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { addPoint, countParm, planeOrientParm, shapeBuilder, shapeGeometry, turnForPlane } from "./shapes.js";

const arcParm: ParmDeclaration = {
  name: "arc",
  label: "Arc Type",
  kind: "menu",
  default: "closed",
  menu: [
    { token: "closed", label: "Closed" },
    { token: "openarc", label: "Open Arc" },
    { token: "slicedarc", label: "Sliced Arc" },
  ],
  help: "Closed: the whole circle, one polygon. Open Arc: an open polyline from Begin Angle to End Angle. Sliced Arc: that arc closed through the centre.",
};

export const circleDeclaration: OperationDeclaration = {
  name: "circle",
  label: "Circle",
  description: "Creates a circle as one polygon in a plane, or an arc of one as a polyline or a wedge.",
  inputs: [],
  parms: [
    { name: "radx", label: "Radius X", kind: "float", default: 1, range: [0, 10], help: "The radius along the plane's first axis." },
    { name: "rady", label: "Radius Y", kind: "float", default: 1, range: [0, 10], help: "The radius along the plane's second axis." },
    ...vectorParms("t", "Center", 0, "Where the middle of the circle is."),
    planeOrientParm,
    { name: "divs", label: "Divisions", kind: "int", default: 12, range: [3, 100], help: "Segments of the circle, or of the arc; at least 3 for a closed circle, 1 for an arc." },
    arcParm,
    { name: "angle1", label: "Begin Angle", kind: "float", default: 0, range: [0, 360], help: "Arcs only: where the arc starts, in degrees from the plane's first axis." },
    { name: "angle2", label: "End Angle", kind: "float", default: 360, range: [0, 360], help: "Arcs only: where the arc ends, in degrees." },
  ],
};

const MAX_DIVISIONS = 100_000;

export const circle: Operation = {
  declaration: circleDeclaration,
  run(_inputs, parms) {
    const rx = numberParm(parms, "radx", 1);
    const ry = numberParm(parms, "rady", 1);
    const arc = menuToken(parms, arcParm);
    const shape = shapeBuilder();
    if (arc === "closed") {
      const divs = countParm(numberParm(parms, "divs", 12), 3, MAX_DIVISIONS);
      const ring: number[] = [];
      for (let i = 0; i < divs; i++) {
        const angle = (2 * Math.PI * i) / divs;
        ring.push(addPoint(shape, rx * Math.cos(angle), ry * Math.sin(angle), 0));
      }
      shape.polygons.push(ring);
    } else {
      const divs = countParm(numberParm(parms, "divs", 12), 1, MAX_DIVISIONS);
      const begin = (numberParm(parms, "angle1", 0) * Math.PI) / 180;
      const end = (numberParm(parms, "angle2", 360) * Math.PI) / 180;
      const points: number[] = [];
      if (arc === "slicedarc") points.push(addPoint(shape, 0, 0, 0));
      for (let i = 0; i <= divs; i++) {
        const angle = begin + ((end - begin) * i) / divs;
        points.push(addPoint(shape, rx * Math.cos(angle), ry * Math.sin(angle), 0));
      }
      shape.polygons.push(points);
      if (arc === "openarc") shape.open.push(0);
    }
    return cleanResult(shapeGeometry(shape, turnForPlane(menuToken(parms, planeOrientParm)), vectorParm(parms, "t", 0)));
  },
};
