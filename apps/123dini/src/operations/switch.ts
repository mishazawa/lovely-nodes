// Switch: passes on one of its inputs, chosen by Select Input (0 the first wire), as
// in Houdini. Only the chosen input is cooked (ADR 0017). Past the last wire it takes
// the last; below 0, the first.
import { emptyGeometry } from "../geometry/index.js";
import { numberParm, type Operation, type OperationDeclaration, type Parms } from "./declaration.js";

export const switchDeclaration: OperationDeclaration = {
  name: "switch",
  label: "Switch",
  description: "Passes on the geometry of one of its inputs, chosen by Select Input; the others are not cooked.",
  aliases: ["choose", "select"],
  inputs: [],
  multiInput: { label: "Input", min: 0 },
  parms: [
    { name: "input", label: "Select Input", kind: "int", default: 0, range: [0, 9], help: "Which wire to pass on, 0 for the first. Past the last wire, the last; below 0, the first." },
  ],
};

/** The wire Select Input picks among `count`, clamped; -1 when there are none. */
export function switchIndex(parms: Parms, count: number): number {
  if (count === 0) return -1;
  return Math.min(count - 1, Math.max(0, Math.round(numberParm(parms, "input", 0))));
}

export const switchOperation: Operation = {
  declaration: switchDeclaration,
  inputsUsed(parms, count) {
    const index = switchIndex(parms, count);
    return index < 0 ? [] : [index];
  },
  run(inputs, parms) {
    const index = switchIndex(parms, inputs.length);
    const chosen = index < 0 ? undefined : inputs[index];
    if (chosen === undefined) {
      const message = inputs.length === 0 ? "no input is wired" : `input ${index} is not connected`;
      return { geometry: emptyGeometry(), problems: inputs.length === 0 ? [] : [{ severity: "warning", message }], log: [] };
    }
    return { geometry: chosen, problems: [], log: [] };
  },
};
