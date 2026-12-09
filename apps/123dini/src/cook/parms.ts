// A node's parm values as its operation takes them: every declared parm present,
// a missing one filled from its default, expressions evaluated (parmValues.ts).
// The first parm that cannot be evaluated is the node's problem.
import type { Path } from "@lovely-nodes/core";
import { declaredParms, type OperationDeclaration, type Parms, type PlainParmValue } from "../operations/index.js";
import type { ParmEvaluator } from "./parmValues.js";

export type NodeParms = { readonly type: "parms"; readonly parms: Parms } | { readonly type: "problem"; readonly message: string };

export function nodeParms(evaluator: ParmEvaluator, path: Path, declaration: OperationDeclaration): NodeParms {
  const parms: Record<string, PlainParmValue> = {};
  // Plain parms and multiparm counts first: how many instances there are depends on the counts.
  const fill = (names: readonly string[]): string | undefined => {
    for (const name of names) {
      if (Object.hasOwn(parms, name)) continue;
      const result = evaluator.valueOf(path, name);
      if (result.type === "problem") return `parm '${name}': ${result.message}`;
      parms[name] = result.value;
    }
    return undefined;
  };
  const counts = (declaration.multiparms ?? []).map((multi) => multi.name);
  const first = fill([...declaration.parms.map((parm) => parm.name), ...counts]);
  if (first !== undefined) return { type: "problem", message: first };
  const rest = fill(declaredParms(declaration, parms).map((parm) => parm.name));
  if (rest !== undefined) return { type: "problem", message: rest };
  return { type: "parms", parms };
}

/** Whether two results of `nodeParms` are the same values (the cook reuses a node's result only then). */
export function sameNodeParms(a: NodeParms, b: NodeParms): boolean {
  if (a.type === "problem") return b.type === "problem" && a.message === b.message;
  if (b.type === "problem") return false;
  const keys = Object.keys(a.parms);
  if (keys.length !== Object.keys(b.parms).length) return false;
  return keys.every((key) => Object.hasOwn(b.parms, key) && a.parms[key] === b.parms[key]);
}
