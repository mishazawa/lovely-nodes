// Attribute Promote: moves an attribute to another class (points to primitives, vertices
// to points, anything to the detail, …), combining the values it gathers, as Houdini's.
import { emptyGeometry, promoteAttribute, type ElementClass, type PromoteMethod } from "../geometry/index.js";
import { menuToken, stringParm, toggleParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";

const CLASSES = [
  { token: "detail", label: "Detail" },
  { token: "primitive", label: "Primitive" },
  { token: "point", label: "Point" },
  { token: "vertex", label: "Vertex" },
];

const fromParm: ParmDeclaration = { name: "inclass", label: "Original Class", kind: "menu", default: "point", menu: CLASSES, help: "The class the attribute is on now." };
const toParm: ParmDeclaration = { name: "outclass", label: "New Class", kind: "menu", default: "primitive", menu: CLASSES, help: "The class to move it to." };
const methodParm: ParmDeclaration = {
  name: "method",
  label: "Promotion Method",
  kind: "menu",
  default: "average",
  menu: [
    { token: "average", label: "Average" },
    { token: "min", label: "Minimum" },
    { token: "max", label: "Maximum" },
    { token: "sum", label: "Sum" },
    { token: "first", label: "First Match" },
    { token: "last", label: "Last Match" },
  ],
  help: "How the values a new element gathers become one: a primitive gathers its points' (or vertices'), a point the primitives' using it, the detail every element's. Strings take the first or last.",
};

export const attribPromoteDeclaration: OperationDeclaration = {
  name: "attribpromote",
  label: "Attribute Promote",
  description: "Moves an attribute from one class to another, combining the values each new element gathers by Average, Minimum, Maximum, Sum, First or Last.",
  aliases: ["promote"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    { name: "inname", label: "Original Name", kind: "string", default: "", help: "The attribute to promote." },
    fromParm,
    toParm,
    methodParm,
    { name: "outname", label: "New Name", kind: "string", default: "", help: "The promoted attribute's name; empty keeps the original's." },
    { name: "deleteoriginal", label: "Delete Original", kind: "toggle", default: true, help: "Remove the attribute from the original class (never P on points)." },
  ],
};

export const attribPromote: Operation = {
  declaration: attribPromoteDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const name = stringParm(parms, "inname", "").trim();
    if (name === "") return { geometry: input, problems: [], log: [] };
    const from = menuToken(parms, fromParm) as ElementClass;
    const to = menuToken(parms, toParm) as ElementClass;
    const newName = stringParm(parms, "outname", "").trim();
    if (to === "point" && (newName || name) === "P") return { geometry: input, problems: [{ severity: "error", message: "promoting onto point P is not allowed" }], log: [] };
    const promoted = promoteAttribute(input, { name, from, to, method: menuToken(parms, methodParm) as PromoteMethod, newName, deleteOriginal: from !== to && toggleParm(parms, "deleteoriginal", true) });
    if (promoted === undefined) return { geometry: input, problems: [{ severity: "warning", message: `there is no ${from} attribute "${name}"` }], log: [] };
    return { geometry: promoted, problems: [], log: [] };
  },
};
