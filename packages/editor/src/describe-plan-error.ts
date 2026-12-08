import { nameOf, type PlanError } from "@lovely-nodes/core";

/** A short human sentence saying why a collapse or extract did nothing. */
export function describePlanError(error: PlanError): string {
  switch (error.type) {
    case "empty-selection":
      return "Can't collapse: nothing is selected";
    case "path-not-found":
      return `Can't do that: ${nameOf(error.path)} no longer exists`;
    case "different-networks":
      return "Can't collapse nodes of different networks";
    case "boundary-node-selected":
      return `Can't collapse ${nameOf(error.path)}: subnet inputs and outputs stay in their subnet`;
    case "collapse-would-loop":
      return `Can't collapse: ${nameOf(error.path)} both reads from the selection and feeds it`;
    case "not-a-subnet":
      return `Can't extract ${nameOf(error.path)}: it is not a subnet`;
    case "splits-block":
      return `Can't do that: ${nameOf(error.path)} and its block end ${nameOf(error.end)} would be in different networks`;
  }
}
