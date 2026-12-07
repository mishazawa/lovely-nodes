// A node's parm values as its operation takes them: every declared parm present,
// a missing one filled from its default, and only plain values. A parm expression
// (lovely-nodes' `{ expr }`, ADR 0023 there) is not evaluated yet: the node gets a
// problem instead. The graph's parm type may not admit expressions in the
// lovely-nodes checkout we build against, so values are checked as `unknown`.
import type { GraphNode } from "@lovely-nodes/core";
import type { OperationDeclaration, Parms, PlainParmValue } from "../operations/index.js";

export type NodeParms = { readonly type: "parms"; readonly parms: Parms } | { readonly type: "problem"; readonly message: string };

function isPlain(value: unknown): value is PlainParmValue {
  return typeof value === "number" || typeof value === "string" || typeof value === "boolean";
}

export function nodeParms(node: GraphNode, declaration: OperationDeclaration): NodeParms {
  const parms: Record<string, PlainParmValue> = {};
  const stored: Readonly<Record<string, unknown>> = node.parms;
  for (const parm of declaration.parms) {
    const value = Object.hasOwn(stored, parm.name) ? stored[parm.name] : undefined;
    if (value === undefined) {
      parms[parm.name] = parm.default;
    } else if (isPlain(value)) {
      parms[parm.name] = value;
    } else {
      return { type: "problem", message: `parm '${parm.name}': expressions are not supported yet` };
    }
  }
  return { type: "parms", parms };
}
