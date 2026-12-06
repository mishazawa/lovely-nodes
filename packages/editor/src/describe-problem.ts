import type { Problem } from "@lovely-nodes/core";

/** A short human sentence for a problem, without the node's name. */
export function describeProblem(problem: Problem): string {
  switch (problem.type) {
    case "empty-input":
      return `input ${problem.input} is empty`;
    case "too-few-inputs":
      return `needs at least ${problem.min} inputs, has ${problem.count}`;
    case "port-type-mismatch":
      return `input ${problem.input} gets ${problem.portType}, accepts ${problem.accepts.join(" | ")}`;
    case "port-out-of-range":
      return `no ${problem.port} ${problem.index}`;
    case "unknown-node-type":
      return `unknown node type ${problem.nodeType}`;
    case "undeclared-parm":
      return `undeclared parm ${problem.parm}`;
    case "invalid-menu-token":
      return `${problem.parm}: "${String(problem.value)}" is not a menu item`;
    case "bypass-type-mismatch":
      return `bypassed, but ${problem.inputType} in and ${problem.outputType} out`;
    case "parent-not-subnet":
      return `inside ${problem.parent}, which is not a subnet`;
    case "outside-subnet":
      return "works only inside a subnet";
    case "subnet-port-out-of-range":
      return `${problem.parm} ${String(problem.value)} is not in 1..${problem.count}`;
    case "missing-subnet-output":
      return `output ${problem.output + 1} has no subnet output inside`;
  }
}
