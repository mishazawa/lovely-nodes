// Attribute Create: one attribute on points, vertices, primitives or the detail, set to
// a value on the elements of a group (every one when Group is empty), as Houdini's
// Attribute Create with one entry. Several entries wait for multiparms
// (mishazawa/lovely-nodes#252).
import { emptyGeometry, groupTableOf, isEveryElement, patternMask, setAttributeValue, type AttributeType, type AttributeValue, type ElementClass } from "../geometry/index.js";
import { menuToken, numberParm, stringParm, type Operation, type OperationDeclaration, type ParmDeclaration, type Parms } from "./declaration.js";
import { groupParm } from "./groupParms.js";

const classParm: ParmDeclaration = {
  name: "class",
  label: "Class",
  kind: "menu",
  default: "point",
  menu: [
    { token: "detail", label: "Detail" },
    { token: "primitive", label: "Primitive" },
    { token: "point", label: "Point" },
    { token: "vertex", label: "Vertex" },
  ],
  help: "Which elements get the attribute.",
};

const typeParm: ParmDeclaration = {
  name: "type",
  label: "Type",
  kind: "menu",
  default: "float",
  menu: [
    { token: "float", label: "Float" },
    { token: "int", label: "Integer" },
    { token: "vector2", label: "Vector 2" },
    { token: "vector", label: "Vector 3" },
    { token: "vector4", label: "Vector 4" },
    { token: "string", label: "String" },
  ],
  help: "The attribute's type: as many components of Value as it has, or String.",
};

export const attribCreateDeclaration: OperationDeclaration = {
  name: "attribcreate",
  label: "Attribute Create",
  description: "Adds an attribute, or sets an existing one, to a value on the elements of a group. Elements outside the group keep their value, or get Default on a new attribute.",
  aliases: ["attribute", "attributecreate", "attrib"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [
    groupParm("Which elements of the Class to set: names, globs, numbers and ranges, `^` to exclude. Empty: every one. Not used for Detail."),
    { name: "name", label: "Name", kind: "string", default: "attribute1", help: "The attribute's name: letters, digits and _, not starting with a digit." },
    classParm,
    typeParm,
    ...[1, 2, 3, 4].map((i): ParmDeclaration => ({ name: `value${i}`, label: i === 1 ? "Value" : `Value ${i}`, kind: "float", default: 0, help: `Component ${i} of the value (used by types with ${i} or more components).` })),
    ...[1, 2, 3, 4].map((i): ParmDeclaration => ({ name: `default${i}`, label: i === 1 ? "Default" : `Default ${i}`, kind: "float", default: 0, help: `Component ${i} of the value elements outside the group get when the attribute is new.` })),
    { name: "string", label: "String", kind: "string", default: "", help: "The value of a String attribute." },
  ],
};

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function numbers(parms: Parms, base: string): number[] {
  return [1, 2, 3, 4].map((i) => numberParm(parms, `${base}${i}`, 0));
}

/** The value and default of `type` from the parms. */
function valueOf(type: AttributeType, parms: Parms, base: "value" | "default"): AttributeValue {
  if (type === "string") return base === "value" ? stringParm(parms, "string", "") : "";
  const all = numbers(parms, base);
  if (type === "int") return Math.trunc(all[0] ?? 0);
  const size = type === "float" ? 1 : type === "vector2" ? 2 : type === "vector" ? 3 : 4;
  return all.slice(0, size);
}

export const attribCreate: Operation = {
  declaration: attribCreateDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const name = stringParm(parms, "name", "").trim();
    if (!NAME.test(name)) return { geometry: input, problems: [{ severity: "error", message: `"${name}" is not an attribute name` }], log: [] };
    const elementClass = menuToken(parms, classParm) as ElementClass;
    const type = menuToken(parms, typeParm) as AttributeType;
    if (elementClass === "point" && name === "P" && type !== "vector") {
      return { geometry: input, problems: [{ severity: "error", message: "P on points must be a Vector 3" }], log: [] };
    }
    const pattern = stringParm(parms, "group", "");
    const rows = elementClass === "detail" || isEveryElement(pattern) ? undefined : patternMask(groupTableOf(input, elementClass), pattern);
    const geometry = setAttributeValue(input, elementClass, name, type, valueOf(type, parms, "value"), rows, valueOf(type, parms, "default"));
    return { geometry, problems: [], log: [] };
  },
};
