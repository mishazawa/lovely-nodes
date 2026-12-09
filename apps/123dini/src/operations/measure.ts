// Measure: a primitive attribute with each primitive's perimeter (a polyline's length)
// or area, as Houdini's Measure for those two.
import { createAttribute, emptyGeometry, primitiveAreas, primitivePerimeters, withAttribute } from "../geometry/index.js";
import { menuToken, stringParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";

const measureParm: ParmDeclaration = {
  name: "measure",
  label: "Measure",
  kind: "menu",
  default: "perimeter",
  menu: [
    { token: "perimeter", label: "Perimeter / Length" },
    { token: "area", label: "Area" },
  ],
  help: "Perimeter: the length round a polygon, or along an open polyline. Area: a polygon's area (0 for polylines).",
};

export const measureDeclaration: OperationDeclaration = {
  name: "measure",
  label: "Measure",
  description: "Stores each primitive's perimeter (or a polyline's length) or area in a primitive attribute.",
  aliases: ["area", "perimeter", "length"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    measureParm,
    { name: "attribname", label: "Attribute Name", kind: "string", default: "", help: "The attribute to write; empty uses the measure's name, `perimeter` or `area`." },
  ],
};

export const measure: Operation = {
  declaration: measureDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const kind = menuToken(parms, measureParm);
    const name = stringParm(parms, "attribname", "").trim() || kind;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return { geometry: input, problems: [{ severity: "error", message: `"${name}" is not an attribute name` }], log: [] };
    const values = kind === "area" ? primitiveAreas(input) : primitivePerimeters(input);
    const attribute = createAttribute("float", input.primitives.count);
    attribute.values.set(values);
    return { geometry: withAttribute(input, "primitive", name, attribute), problems: [], log: [] };
  },
};
