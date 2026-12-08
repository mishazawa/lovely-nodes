// Merge: the geometries of every wired input, one after another, in wire order.
import { emptyGeometry, mergeGeometries, type Geometry } from "../geometry/index.js";
import type { Operation, OperationDeclaration } from "./declaration.js";

export const mergeDeclaration: OperationDeclaration = {
  name: "merge",
  label: "Merge",
  description:
    "Combines the geometry of its inputs into one: the elements of the first wire, then the second, and so on. Attributes and groups are the union of the inputs'; elements from an input without one get its default.",
  aliases: ["combine"],
  inputs: [],
  multiInput: { label: "Geometry", min: 0 },
  parms: [],
};

export const merge: Operation = {
  declaration: mergeDeclaration,
  run(inputs) {
    const connected = inputs.filter((input): input is Geometry => input !== undefined);
    if (connected.length === 0) return { geometry: emptyGeometry(), problems: [], log: [] };
    const { geometry, conflicts } = mergeGeometries(connected);
    return {
      geometry,
      problems: conflicts.map((message) => ({ severity: "warning" as const, message: `${message}; the later input's values are left out` })),
      log: [],
    };
  },
};
