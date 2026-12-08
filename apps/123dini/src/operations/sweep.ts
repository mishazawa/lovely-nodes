// Sweep: cross sections carried along backbone curves (geometry layer's sweepGeometry).
// The section is built in (Ribbon, Square Tube, Round Tube) or every primitive of the
// second input, whose XY plane lies across the curve and whose Z runs along it.
import { emptyGeometry, sectionsFromGeometry, sweepGeometry, type SweepSection } from "../geometry/index.js";
import { menuToken, numberParm, toggleParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { countParm } from "./shapes.js";

const shapeParm: ParmDeclaration = {
  name: "surfaceshape",
  label: "Surface Shape",
  kind: "menu",
  default: "tube",
  menu: [
    { token: "input", label: "Second Input Cross Sections" },
    { token: "ribbon", label: "Ribbon" },
    { token: "square", label: "Square Tube" },
    { token: "tube", label: "Round Tube" },
  ],
  help: "The cross section: every primitive of the second input, or a built-in shape of Width.",
};

export const sweepDeclaration: OperationDeclaration = {
  name: "sweep",
  label: "Sweep",
  description: "Carries a cross section along curves: ribbons, tubes, or the shapes of the second input.",
  aliases: ["tube along curve", "extrude along curve"],
  inputs: [
    { label: "Backbone Curves", required: true, help: "The curves to sweep along: polylines, or closed polygons as closed curves. A point up (else N) sets the section's up." },
    { label: "Cross Sections", required: false, help: "With Surface Shape set to Second Input: each primitive is swept, its XY plane across the curve." },
  ],
  parms: [
    shapeParm,
    { name: "width", label: "Width", kind: "float", default: 0.2, range: [0, 2], help: "Built-in shapes: the ribbon's width, the square's side, the tube's diameter." },
    { name: "cols", label: "Columns", kind: "int", default: 8, range: [1, 64], help: "Built-in shapes: segments across the ribbon, points round the tube. The square has four." },
    { name: "scale", label: "Scale", kind: "float", default: 1, range: [0, 5], help: "Scales the cross section." },
    { name: "twist", label: "Twist", kind: "float", default: 0, range: [-720, 720], help: "Degrees the section turns from the start of each curve to its end." },
    { name: "roll", label: "Roll", kind: "float", default: 0, range: [-180, 180], help: "Degrees the section is turned about the curve everywhere." },
    { name: "endcaps", label: "End Caps", kind: "toggle", default: false, help: "Close a closed section with a polygon at both ends of an open curve." },
  ],
};

/** The built-in section `token` of `width`, wound counter-clockwise seen from the curve's direction. */
export function builtInSection(token: string, width: number, columns: number): SweepSection {
  const half = width / 2;
  if (token === "ribbon") {
    // From +x to -x, so the ribbon faces up (+Y of the frame).
    const points: number[] = [];
    for (let i = 0; i <= columns; i++) points.push(half - (width * i) / columns, 0, 0);
    return { points, closed: false };
  }
  if (token === "square") return { points: [half, -half, 0, half, half, 0, -half, half, 0, -half, -half, 0], closed: true };
  const count = Math.max(3, columns);
  const points: number[] = [];
  for (let i = 0; i < count; i++) points.push(half * Math.cos((2 * Math.PI * i) / count), half * Math.sin((2 * Math.PI * i) / count), 0);
  return { points, closed: true };
}

export const sweep: Operation = {
  declaration: sweepDeclaration,
  run(inputs, parms) {
    const backbones = inputs[0];
    if (backbones === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const shape = menuToken(parms, shapeParm);
    let sections: SweepSection[];
    if (shape === "input") {
      const second = inputs[1];
      if (second === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the cross sections input is not connected" }], log: [] };
      sections = sectionsFromGeometry(second);
    } else {
      sections = [builtInSection(shape, numberParm(parms, "width", 0.2), countParm(numberParm(parms, "cols", 8), 1, 1024))];
    }
    const geometry = sweepGeometry(backbones, sections, {
      scale: numberParm(parms, "scale", 1),
      twist: numberParm(parms, "twist", 0),
      roll: numberParm(parms, "roll", 0),
      capEnds: toggleParm(parms, "endcaps", false),
    });
    return { geometry, problems: [], log: [] };
  },
};
