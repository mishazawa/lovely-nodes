// Null: passes its input through unchanged. A named place in the network to point at
// (an output, a reference for later nodes) that does nothing itself.
import { emptyGeometry } from "../geometry/index.js";
import type { Operation, OperationDeclaration } from "./declaration.js";

export const nullDeclaration: OperationDeclaration = {
  name: "null",
  label: "Null",
  description: "Passes its input through unchanged. Useful as a named output or a marker in the network.",
  aliases: ["output", "out"],
  inputs: [{ label: "Geometry", required: false }],
  parms: [],
};

export const nullOperation: Operation = {
  declaration: nullDeclaration,
  run(inputs) {
    return { geometry: inputs[0] ?? emptyGeometry(), problems: [], log: [] };
  },
};
