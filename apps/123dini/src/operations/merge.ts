// Merge: the geometries of every connected input, one after another.
import { emptyGeometry, mergeGeometries, type Geometry } from "../geometry/index.js";
import type { Operation, OperationDeclaration } from "./declaration.js";

/** How many inputs Merge has; lovely-nodes has no growing input list yet. */
export const MERGE_INPUTS = 4;

export const mergeDeclaration: OperationDeclaration = {
  name: "merge",
  label: "Merge",
  description:
    "Combines the geometry of its inputs into one: the elements of input 1, then input 2, and so on. Attributes and groups are the union of the inputs'; elements from an input without one get its default.",
  aliases: ["combine"],
  inputs: Array.from({ length: MERGE_INPUTS }, (_, i) => ({ label: `Input ${i + 1}`, required: false })),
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
