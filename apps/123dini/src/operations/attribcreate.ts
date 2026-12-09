// Attribute Create, as Houdini's: a multiparm of attributes, each on points, vertices,
// primitives or the detail, set to a value on the elements of the Group (every one when
// it is empty) and to Default on the others when new. Entries apply in order.
import { emptyGeometry, groupTableOf, isEveryElement, patternMask, setAttributeValue, type AttributeType, type AttributeValue, type ElementClass, type Geometry } from "../geometry/index.js";
import {
  instanceName,
  menuToken,
  multiparmCount,
  stringParm,
  vectorParm,
  vectorParms,
  type MultiParmDeclaration,
  type Operation,
  type OperationDeclaration,
  type OperationProblem,
  type ParmDeclaration,
  type Parms,
} from "./declaration.js";
import { groupParm } from "./groupParms.js";

const classParm: ParmDeclaration = {
  name: "class#",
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
  name: "type#",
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

const attributesMultiparm: MultiParmDeclaration = {
  name: "numattr",
  label: "Number of Attributes",
  default: 1,
  help: "How many attributes to create, applied in order.",
  parms: [
    { name: "name#", label: "Name", kind: "string", default: "attribute1", help: "The attribute's name: letters, digits and _, not starting with a digit. Empty: this entry does nothing." },
    classParm,
    typeParm,
    ...vectorParms("value#", "Value", 0, "The value, as many components as the type has.", [-10, 10], 4),
    ...vectorParms("default#", "Default", 0, "What elements outside the group get when the attribute is new.", [-10, 10], 4),
    { name: "string#", label: "String", kind: "string", default: "", help: "The value of a String attribute." },
  ],
};

export const attribCreateDeclaration: OperationDeclaration = {
  name: "attribcreate",
  label: "Attribute Create",
  description: "Adds attributes, or sets existing ones, to a value on the elements of a group. Elements outside the group keep their value, or get Default on a new attribute.",
  aliases: ["attribute", "attributecreate", "attrib"],
  inputs: [{ label: "Geometry", required: true }],
  parms: [groupParm("Which elements of each attribute's Class to set: names, globs, numbers and ranges, `^` to exclude. Empty: every one. Not used for Detail.")],
  multiparms: [attributesMultiparm],
};

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The value or default of entry `index` for `type`. */
function valueOf(type: AttributeType, parms: Parms, base: "value#" | "default#", index: number): AttributeValue {
  if (type === "string") return base === "value#" ? stringParm(parms, instanceName("string#", index), "") : "";
  const name = instanceName(base, index);
  const all = [...vectorParm(parms, name, 0), Number(parms[`${name}w`] ?? 0)];
  if (type === "int") return Math.trunc(all[0] ?? 0);
  const size = type === "float" ? 1 : type === "vector2" ? 2 : type === "vector" ? 3 : 4;
  return all.slice(0, size);
}

/** Entry `index` applied to `geometry`; a problem instead when its name or type cannot be. */
function createEntry(geometry: Geometry, parms: Parms, index: number): Geometry | OperationProblem {
  const name = stringParm(parms, instanceName("name#", index), "").trim();
  if (name === "") return geometry;
  if (!NAME.test(name)) return { severity: "error", message: `attribute ${index}: "${name}" is not an attribute name` };
  const elementClass = menuToken(parms, { ...classParm, name: instanceName(classParm.name, index) }) as ElementClass;
  const type = menuToken(parms, { ...typeParm, name: instanceName(typeParm.name, index) }) as AttributeType;
  if (elementClass === "point" && name === "P" && type !== "vector") return { severity: "error", message: `attribute ${index}: P on points must be a Vector 3` };
  const pattern = stringParm(parms, "group", "");
  const rows = elementClass === "detail" || isEveryElement(pattern) ? undefined : patternMask(groupTableOf(geometry, elementClass), pattern);
  return setAttributeValue(geometry, elementClass, name, type, valueOf(type, parms, "value#", index), rows, valueOf(type, parms, "default#", index));
}

export const attribCreate: Operation = {
  declaration: attribCreateDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    let geometry = input;
    for (let index = 1; index <= multiparmCount(parms, attributesMultiparm); index++) {
      const next = createEntry(geometry, parms, index);
      // A broken entry stops the node, which passes its input on, as before.
      if ("severity" in next) return { geometry: input, problems: [next], log: [] };
      geometry = next;
    }
    return { geometry, problems: [], log: [] };
  },
};
