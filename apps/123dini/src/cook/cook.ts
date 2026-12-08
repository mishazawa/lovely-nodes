// The cook: the geometry of one target node, computed upstream first, reusing the
// cached result of every node that has not changed. Pure apart from its cache,
// which is a value passed in and returned. See docs/ARCHITECTURE.md, "Cook".
//
// The cache is keyed on the node object itself: lovely-nodes graphs are immutable
// with structural sharing, so an unchanged node is the same object from one graph
// to the next, and a renamed node keeps its object (and its entry). An entry is
// reused when the input geometries it was computed from are the same objects as
// now and its parm values are the same; any upstream recompute makes a new
// geometry, so it ripples downstream. The parm values are compared because an
// expression may read another node's parm: changing that parm leaves this node's
// object as it was, but changes its values.
//
// A node that loads from the stash (File Cache with Load from Cache on) outputs the
// stashed geometry and its inputs are not cooked at all (ADR 0008). The stash is the
// app's, passed in like the cache; the cook only reads it (saving is saveToStash.ts).
import { effectiveSource, forwardedSource, wiresInto, type Graph, type GraphNode, type Path } from "@lovely-nodes/core";
import { emptyGeometry, type Geometry } from "../geometry/index.js";
import type { Operation, OperationInputs, OperationProblem, OperationResult } from "../operations/index.js";
import type { OperationLookup } from "./operationLookup.js";
import { createParmEvaluator } from "./parmValues.js";
import { nodeParms, sameNodeParms, type NodeParms } from "./parms.js";
import type { CookLog, CookProblem } from "./problems.js";

export type { OperationLookup } from "./operationLookup.js";

type CacheEntry = {
  readonly inputs: OperationInputs;
  readonly parms: NodeParms;
  readonly result: OperationResult;
};

/** The last result of each node, with the inputs it was computed from. Opaque to callers. */
export type CookCache = ReadonlyMap<GraphNode, CacheEntry>;

export const EMPTY_COOK_CACHE: CookCache = new Map();

/** Geometry stored by name, for nodes that load instead of computing (File Cache). Held by the app; the cook only reads it. */
export type GeometryStash = ReadonlyMap<string, Geometry>;

export const EMPTY_STASH: GeometryStash = new Map();

/** What a node loading a missing name outputs: one shared object, so the nodes below stay cache hits. */
const NOTHING_STASHED: Geometry = emptyGeometry();

export type CookResult = {
  /** The geometry of the target, or undefined when the target stands for nothing (a dot with no input, an empty subnet). */
  readonly geometry: Geometry | undefined;
  /** The node whose geometry that is: the target, or what a bypassed target, a dot or a subnet stands for. */
  readonly node: Path | undefined;
  readonly cache: CookCache;
  /** Problems of the target and every node it was computed from, upstream first. */
  readonly problems: readonly CookProblem[];
  /** `printf` output of those nodes, upstream first; nodes that printed nothing are left out. */
  readonly logs: readonly CookLog[];
};

function failed(message: string, geometry: Geometry = emptyGeometry()): OperationResult {
  return { geometry, problems: [{ severity: "error", message }], log: [] };
}

function sameInputs(a: OperationInputs, b: OperationInputs): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Runs one node's operation on its input geometries and parm values, or says why it cannot. Never throws. */
function computeNode(operation: Operation, inputs: OperationInputs, parms: NodeParms): OperationResult {
  const { declaration } = operation;
  for (let i = 0; i < declaration.inputs.length; i++) {
    const input = declaration.inputs[i];
    if (input?.required === true && inputs[i] === undefined) {
      return failed(`input ${i + 1} (${input.label}) is not connected`);
    }
  }
  const multi = declaration.multiInput;
  if (multi !== undefined && inputs.length - declaration.inputs.length < multi.min) {
    return failed(`${multi.label} needs at least ${multi.min} wires`);
  }
  if (parms.type === "problem") return failed(parms.message, inputs[0] ?? emptyGeometry());
  try {
    return operation.run(inputs, parms.parms);
  } catch (error) {
    // Operations never throw by contract; this keeps one broken operation from taking the app down.
    return failed(`internal error: ${error instanceof Error ? error.message : String(error)}`, inputs[0] ?? emptyGeometry());
  }
}

/** The stashed geometry under `name`, or why there is none. */
function loadStashed(stash: GeometryStash, name: string): OperationResult {
  if (name === "") return failed("Cache Name is empty", NOTHING_STASHED);
  const geometry = stash.get(name);
  if (geometry === undefined) return failed(`nothing is cached under '${name}' yet`, NOTHING_STASHED);
  return { geometry, problems: [], log: [] };
}

export function cook(
  graph: Graph,
  target: Path,
  cache: CookCache,
  operationOf: OperationLookup,
  stash: GeometryStash = EMPTY_STASH,
): CookResult {
  const next = new Map<GraphNode, CacheEntry>();
  const live = new Set(Object.values(graph.nodes));
  for (const [node, entry] of cache) if (live.has(node)) next.set(node, entry);

  const evaluator = createParmEvaluator(graph, operationOf);
  const done = new Map<Path, OperationResult>();
  const visiting = new Set<Path>();
  const problems: CookProblem[] = [];
  const logs: CookLog[] = [];

  function finish(path: Path, result: OperationResult): OperationResult {
    done.set(path, result);
    for (const problem of result.problems) problems.push(withPath(path, problem));
    if (result.log.length > 0) logs.push({ path, lines: result.log });
    return result;
  }

  function cookNode(path: Path): OperationResult {
    const known = done.get(path);
    if (known !== undefined) return known;
    if (visiting.has(path)) return finish(path, failed("the node feeds into itself"));
    const node = graph.nodes[path];
    if (node === undefined) return finish(path, failed(`there is no node ${path}`));
    const operation = operationOf(node.type);
    if (operation === undefined) return finish(path, failed(`unknown node type ${node.type}`));

    // Parms first: they decide whether the inputs are needed at all.
    const parms = nodeParms(evaluator, path, operation.declaration);
    const use = operation.stash;
    if (use !== undefined && parms.type === "parms" && use.loads(parms.parms)) return finish(path, loadStashed(stash, use.name(parms.parms)));

    visiting.add(path);
    // The multi-input's wires follow the fixed inputs, numbered on with no gaps.
    const first = operation.declaration.inputs.length;
    const count = first + (operation.declaration.multiInput === undefined ? 0 : wiresInto(graph.wires, path).filter((wire) => wire.to.input >= first).length);
    // An operation may read only some inputs (Switch, ADR 0017): the others are not cooked.
    const used = operation.inputsUsed !== undefined && parms.type === "parms" ? new Set(operation.inputsUsed(parms.parms, count)) : undefined;
    const inputs: (Geometry | undefined)[] = [];
    for (let i = 0; i < count; i++) {
      const source = used !== undefined && !used.has(i) ? undefined : effectiveSource(graph, { node: path, input: i });
      inputs.push(source === undefined ? undefined : cookNode(source.node).geometry);
    }
    visiting.delete(path);

    const entry = next.get(node);
    if (entry !== undefined && sameInputs(entry.inputs, inputs) && sameNodeParms(entry.parms, parms)) return finish(path, entry.result);
    const result = computeNode(operation, inputs, parms);
    next.set(node, { inputs, parms, result });
    return finish(path, result);
  }

  const source = forwardedSource(graph, { node: target, output: 0 });
  if (source === undefined) return { geometry: undefined, node: undefined, cache: next, problems, logs };
  const result = cookNode(source.node);
  return { geometry: result.geometry, node: source.node, cache: next, problems, logs };
}

function withPath(path: Path, problem: OperationProblem): CookProblem {
  return problem.range === undefined
    ? { path, severity: problem.severity, message: problem.message }
    : { path, severity: problem.severity, message: problem.message, range: problem.range };
}
