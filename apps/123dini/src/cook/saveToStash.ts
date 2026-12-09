// Saving into the stash: what a File Cache's Save to Cache button does (ADR 0008).
// Cooks what reaches the node's input 1, with the cook cache, and returns a new
// stash holding that geometry under the node's name. Pure: the stash and the cache
// are values passed in and returned; the app keeps them.
import { effectiveSource, type Graph, type Path } from "@lovely-nodes/core";
import { cook, type CookCache, type GeometryStash } from "./cook.js";
import type { OperationLookup } from "./operationLookup.js";
import { createParmEvaluator } from "./parmValues.js";
import { nodeParms } from "./parms.js";
import type { CookProblem } from "./problems.js";

export type SaveResult =
  | {
      readonly type: "saved";
      readonly name: string;
      readonly stash: GeometryStash;
      readonly cache: CookCache;
      /** Problems of the nodes cooked to get the input; the geometry is saved anyway, as Houdini writes what it cooked. */
      readonly problems: readonly CookProblem[];
    }
  | { readonly type: "problem"; readonly problem: CookProblem };

export function saveToStash(
  graph: Graph,
  path: Path,
  cache: CookCache,
  operationOf: OperationLookup,
  stash: GeometryStash,
): SaveResult {
  const problem = (message: string): SaveResult => ({ type: "problem", problem: { path, severity: "error", message } });
  const node = graph.nodes[path];
  if (node === undefined) return problem(`there is no node ${path}`);
  const operation = operationOf(node.type);
  const use = operation?.stash;
  if (operation === undefined || use === undefined) return problem(`${path} does not save to a cache`);

  const parms = nodeParms(createParmEvaluator(graph, operationOf), path, operation.declaration);
  if (parms.type === "problem") return problem(parms.message);
  const name = use.name(parms.parms);
  if (name === "") return problem("Cache Name is empty");

  const source = effectiveSource(graph, { node: path, input: 0 });
  if (source === undefined) return problem("nothing to save: input 1 is not connected");
  const result = cook(graph, source.node, cache, operationOf, stash);
  if (result.geometry === undefined) return problem("nothing to save: the input has no geometry");
  return { type: "saved", name, stash: new Map(stash).set(name, result.geometry), cache: result.cache, problems: result.problems };
}
