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
//
// A locked node (ADR 0022) outputs the geometry the stash keeps for it (lock.ts) and
// its inputs are not cooked, like a loading File Cache; with nothing kept yet it cooks.
//
// For-Each loops (ADR 0021): a Block End runs the body between its Block Begin and
// itself once per iteration. Inside an iteration the begin outputs that iteration's
// geometry and each Block Metadata its numbers; the body's nodes are cooked in the
// iteration's context. A body node keeps the entries of the first and the last
// iteration only (contextSlots.ts), so the cache does not grow with the iteration
// count. The Block End keeps its own result with what the loop depended on: its
// block's nodes, their parms and wires, and every geometry and stash entry the body
// read from outside the block. When all of that is unchanged the body does not run;
// any change inside it runs every iteration again, as in Houdini. Nodes outside the
// block are cooked once, outside any iteration. A begin or metadata cooked from
// outside its loop (the display flag on a body node) shows the first iteration, or
// Single Pass's.
import { effectiveSource, forwardedSource, wiresInto, type Graph, type GraphNode, type Path } from "@lovely-nodes/core";
import { emptyGeometry, type Geometry } from "../geometry/index.js";
import {
  beginMethod,
  gatherResults,
  loopPlan,
  metadataGeometry,
  type LoopPlan,
  type Operation,
  type OperationDeclaration,
  type OperationInputs,
  type OperationProblem,
  type OperationResult,
} from "../operations/index.js";
import { blockOf, linkedEnd, type CookBlock } from "./blocks.js";
import { emptySlots, slotCount, slotOf, withSlot, type ContextSlots } from "./contextSlots.js";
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

/** A loop's iterations, computed once per source geometry and end parms, with the first iteration's metadata geometry made once. */
type PlanEntry = {
  readonly source: Geometry;
  readonly parms: NodeParms;
  readonly plan: LoopPlan;
  readonly metas: { first?: Geometry };
};

/** A node of a block as a loop ran with it: the node object and its parms in the first iteration (none when nothing ran). */
type BlockNodeState = { readonly path: Path; readonly node: GraphNode | undefined; readonly parms: NodeParms | undefined };

/** What a loop read from outside its block while it ran: geometries by node, and stash entries by name. */
type LoopReads = {
  readonly geometries: Map<Path, Geometry | undefined>;
  readonly stash: Map<string, Geometry | undefined>;
};

/** A Block End's result with everything it depended on; reused when all of that is unchanged. */
type LoopEntry = {
  readonly endParms: NodeParms;
  readonly beginInput: Geometry;
  readonly source: Geometry;
  readonly method: ReturnType<typeof beginMethod>;
  readonly wiring: string;
  readonly nodes: readonly BlockNodeState[];
  readonly reads: LoopReads;
  readonly result: OperationResult;
  /** The problems and logs of the block's nodes in every iteration, given again when the entry is reused. */
  readonly problems: readonly CookProblem[];
  readonly logs: readonly CookLog[];
};

/**
 * A node's last results by iteration context: "" outside any loop, else the loops and
 * iterations it ran in (`/foreach_end1:3`), only the first and the last kept. A Block
 * End's plans and loop results by the same key.
 */
type NodeCache = {
  readonly results: ContextSlots<CacheEntry>;
  readonly plans: ContextSlots<PlanEntry>;
  readonly loops: ContextSlots<LoopEntry>;
};

/** The last results of each node, with the inputs they were computed from. Opaque to callers. */
export type CookCache = ReadonlyMap<GraphNode, NodeCache>;

export const EMPTY_COOK_CACHE: CookCache = new Map();

/** How many results, plans and loop results the cache keeps in all; bounded per node, whatever the iteration counts. */
export function cookCacheSize(cache: CookCache): number {
  let size = 0;
  for (const entry of cache.values()) size += slotCount(entry.results) + slotCount(entry.plans) + slotCount(entry.loops);
  return size;
}

/** Geometry stored by name, for nodes that load instead of computing (File Cache). Held by the app; the cook only reads it. */
export type GeometryStash = ReadonlyMap<string, Geometry>;

export const EMPTY_STASH: GeometryStash = new Map();

/** The stash names of locked nodes' geometry start with this (lock.ts). */
export const LOCK_PREFIX = "lock:";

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


/** One iteration of a loop being run: what its begin and metadata nodes output. */
type Frame = {
  readonly block: CookBlock;
  readonly begin: Geometry;
  readonly meta: Geometry;
  readonly parent: Frame | undefined;
  /** The cache and memo key of the iteration: the enclosing loops' and this one's iterations. */
  readonly key: string;
  /** Whether this is the first iteration of its loop and of every enclosing one: its entries go in the first slot. */
  readonly first: boolean;
  /** What the loop's run read from outside its block, shared by all its iterations. */
  readonly reads: LoopReads;
};

/** What every iteration of a loop needs, worked out once per cook of its end. */
type LoopSetup = {
  readonly block: CookBlock;
  readonly endParms: NodeParms & { readonly type: "parms" };
  readonly beginInput: Geometry;
  readonly source: Geometry;
  readonly planEntry: PlanEntry;
  readonly method: ReturnType<typeof beginMethod>;
};

type MutableNodeCache = { results: ContextSlots<CacheEntry>; plans: ContextSlots<PlanEntry>; loops: ContextSlots<LoopEntry> };

export function cook(
  graph: Graph,
  target: Path,
  cache: CookCache,
  operationOf: OperationLookup,
  stash: GeometryStash = EMPTY_STASH,
): CookResult {
  const next = new Map<GraphNode, MutableNodeCache>();
  const live = new Set(Object.values(graph.nodes));
  for (const [node, entry] of cache) if (live.has(node)) next.set(node, { ...entry });

  /** The iteration a parm expression's `detail()` reads in: the frame of the node whose parms are being evaluated. */
  let evaluating: Frame | undefined;
  const evaluator = createParmEvaluator(graph, operationOf, (path) => cookNode(path, evaluating).geometry);
  const done = new Map<string, OperationResult>();
  const visiting = new Set<string>();
  const problems: CookProblem[] = [];
  const logs: CookLog[] = [];

  function cacheOf(node: GraphNode): MutableNodeCache {
    let entry = next.get(node);
    if (entry === undefined) {
      entry = { results: emptySlots(), plans: emptySlots(), loops: emptySlots() };
      next.set(node, entry);
    }
    return entry;
  }

  function finish(key: string, path: Path, result: OperationResult): OperationResult {
    done.set(key, result);
    for (const problem of result.problems) problems.push(withPath(path, problem));
    if (result.log.length > 0) logs.push({ path, lines: result.log });
    return result;
  }

  function parmsIn(path: Path, declaration: OperationDeclaration, frame: Frame | undefined): NodeParms {
    const before = evaluating;
    evaluating = frame;
    const parms = nodeParms(evaluator, path, declaration);
    evaluating = before;
    return parms;
  }

  /** The stash entry under `name`, noted as read by every loop running round `frame`. */
  function stashed(name: string, frame: Frame | undefined): Geometry | undefined {
    const geometry = stash.get(name);
    for (let f = frame; f !== undefined; f = f.parent) f.reads.stash.set(name, geometry);
    return geometry;
  }

  /** The geometry wired into `input` of `path`, cooked; undefined when nothing is. */
  function inputOf(path: Path, input: number, frame: Frame | undefined): Geometry | undefined {
    const source = effectiveSource(graph, { node: path, input });
    return source === undefined ? undefined : cookNode(source.node, frame).geometry;
  }

  function cookNode(path: Path, outer: Frame | undefined): OperationResult {
    // A node belongs to the innermost running iteration whose block holds it; outside every block, to none.
    // The loops it lies outside of note its geometry as read from outside their block.
    let frame = outer;
    const outside: Frame[] = [];
    while (frame !== undefined && !holds(frame.block, path)) {
      outside.push(frame);
      frame = frame.parent;
    }
    const result = cookHeld(path, frame);
    for (const skipped of outside) skipped.reads.geometries.set(path, result.geometry);
    return result;
  }

  /** A node in the iteration `frame` (the innermost one whose block holds it), or outside every loop. */
  function cookHeld(path: Path, frame: Frame | undefined): OperationResult {
    if (frame !== undefined && path === frame.block.begin) return cleanOf(frame.begin);
    if (frame !== undefined && frame.block.metas.has(path)) return cleanOf(frame.meta);

    const key = `${frame?.key ?? ""}|${path}`;
    const known = done.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) return finish(key, path, failed("the node feeds into itself"));
    const node = graph.nodes[path];
    if (node === undefined) return finish(key, path, failed(`there is no node ${path}`));
    const operation = operationOf(node.type);
    if (operation === undefined) return finish(key, path, failed(`unknown node type ${node.type}`));

    if (node.flags.lock === true) {
      const frozen = stashed(LOCK_PREFIX + path, frame);
      if (frozen !== undefined) return finish(key, path, cleanOf(frozen));
    }

    const role = operation.declaration.block;
    if (role !== undefined) {
      visiting.add(key);
      const result = role.role === "end" ? cookLoop(path, node, frame) : cookOutsideLoop(path, role.role, frame);
      visiting.delete(key);
      return finish(key, path, result);
    }

    // Parms first: they decide whether the inputs are needed at all.
    const parms = parmsIn(path, operation.declaration, frame);
    const use = operation.stash;
    if (use !== undefined && parms.type === "parms" && use.loads(parms.parms)) return finish(key, path, loadStashed(use.name(parms.parms), use.missing?.(parms.parms), frame));

    visiting.add(key);
    // The multi-input's wires follow the fixed inputs, numbered on with no gaps.
    const first = operation.declaration.inputs.length;
    const count = first + (operation.declaration.multiInput === undefined ? 0 : wiresInto(graph.wires, path).filter((wire) => wire.to.input >= first).length);
    // An operation may read only some inputs (Switch, ADR 0017): the others are not cooked.
    const used = operation.inputsUsed !== undefined && parms.type === "parms" ? new Set(operation.inputsUsed(parms.parms, count)) : undefined;
    const inputs: (Geometry | undefined)[] = [];
    for (let i = 0; i < count; i++) inputs.push(used !== undefined && !used.has(i) ? undefined : inputOf(path, i, frame));
    visiting.delete(key);

    const cached = cacheOf(node);
    const context = frame?.key ?? "";
    const entry = slotOf(cached.results, context);
    if (entry !== undefined && sameInputs(entry.inputs, inputs) && sameNodeParms(entry.parms, parms)) return finish(key, path, entry.result);
    const result = computeNode(operation, inputs, parms);
    cached.results = withSlot(cached.results, context, { inputs, parms, result }, frame?.first ?? true);
    return finish(key, path, result);
  }

  /** The loop's block, parms, input and iterations, or why it cannot run. */
  function setUpLoop(end: Path, endNode: GraphNode, frame: Frame | undefined): LoopSetup | { readonly problem: string } {
    const block = blockOf(graph, end, operationOf);
    if ("problem" in block) return block;
    const endOperation = operationOf(endNode.type);
    const beginNode = graph.nodes[block.begin];
    const beginOperation = beginNode === undefined ? undefined : operationOf(beginNode.type);
    if (endOperation === undefined || beginOperation === undefined) return { problem: "the block's node types are unknown" };
    const endParms = parmsIn(end, endOperation.declaration, frame);
    if (endParms.type === "problem") return { problem: endParms.message };
    const beginParms = parmsIn(block.begin, beginOperation.declaration, frame);
    if (beginParms.type === "problem") return { problem: `${block.begin}: ${beginParms.message}` };
    const beginInput = inputOf(block.begin, 0, frame) ?? NOTHING_WIRED;
    const source = inputOf(end, 1, frame) ?? beginInput;
    const cached = cacheOf(endNode);
    const context = frame?.key ?? "";
    let planEntry = slotOf(cached.plans, context);
    if (planEntry === undefined || planEntry.source !== source || !sameNodeParms(planEntry.parms, endParms)) {
      planEntry = { source, parms: endParms, plan: loopPlan(endParms.parms, source), metas: {} };
      cached.plans = withSlot(cached.plans, context, planEntry, frame?.first ?? true);
    }
    return { block, endParms, beginInput, source, planEntry, method: beginMethod(beginParms.parms) };
  }

  function beginOutput(setup: LoopSetup, iteration: number, previous: Geometry | undefined): Geometry {
    switch (setup.method) {
      case "piece":
        return setup.planEntry.plan.pieces?.[iteration] ?? setup.source;
      case "input":
        return setup.beginInput;
      case "feedback":
        return previous ?? setup.beginInput;
    }
  }

  /** An iteration's metadata geometry; the first iteration's is the same object from cook to cook, for what shows it. */
  function metaOutput(setup: LoopSetup, iteration: number): Geometry {
    const { plan, metas } = setup.planEntry;
    const make = () => metadataGeometry(iteration, plan.count, plan.values[iteration] ?? iteration);
    if (iteration !== (plan.run[0] ?? 0)) return make();
    metas.first ??= make();
    return metas.first;
  }

  function frameOf(setup: LoopSetup, end: Path, parent: Frame | undefined, reads: LoopReads, iteration: number, previous: Geometry | undefined): Frame {
    return {
      block: setup.block,
      begin: beginOutput(setup, iteration, previous),
      meta: metaOutput(setup, iteration),
      parent,
      key: `${parent?.key ?? ""}/${end}:${iteration}`,
      first: (parent?.first ?? true) && iteration === setup.planEntry.plan.run[0],
      reads,
    };
  }

  /** The block's nodes with their parms in the first iteration: what, with the wires and the reads, decides whether the loop changed. */
  function blockNodes(block: CookBlock, first: Frame | undefined): BlockNodeState[] {
    const paths = [block.begin, ...block.metas, ...block.body].sort();
    return paths.map((path) => {
      const node = graph.nodes[path];
      const operation = node === undefined ? undefined : operationOf(node.type);
      const parms = operation === undefined || first === undefined ? undefined : parmsIn(path, operation.declaration, first);
      return { path, node, parms };
    });
  }

  /** The wires into the block's nodes and its end, as one text. */
  function wiringOf(block: CookBlock): string {
    const paths = [block.begin, ...block.metas, ...block.body, block.end];
    const wires = paths.flatMap((path) => wiresInto(graph.wires, path).map((w) => `${w.from.node}:${w.from.output}>${w.to.node}:${w.to.input}`));
    return wires.sort().join("\n");
  }

  /** Whether a kept loop result still holds: the same setup, block, wires, and the same geometry and stash entries read from outside. */
  function loopUnchanged(kept: LoopEntry, setup: LoopSetup, wiring: string, nodes: readonly BlockNodeState[], frame: Frame | undefined): boolean {
    if (!sameNodeParms(kept.endParms, setup.endParms) || kept.beginInput !== setup.beginInput || kept.source !== setup.source) return false;
    if (kept.method !== setup.method || kept.wiring !== wiring || !sameBlockNodes(kept.nodes, nodes)) return false;
    for (const [path, geometry] of kept.reads.geometries) if (cookNode(path, frame).geometry !== geometry) return false;
    for (const [name, geometry] of kept.reads.stash) if (stash.get(name) !== geometry) return false;
    return true;
  }

  /** A Block End: the body once per iteration, the results gathered. */
  function cookLoop(end: Path, endNode: GraphNode, frame: Frame | undefined): OperationResult {
    const setup = setUpLoop(end, endNode, frame);
    if ("problem" in setup) return failed(setup.problem);
    const body = effectiveSource(graph, { node: end, input: 0 });
    if (body === undefined) return failed("input 1 (Body) is not connected");
    const { block } = setup;
    const { run } = setup.planEntry.plan;
    const reads: LoopReads = { geometries: new Map(), stash: new Map() };
    const firstIteration = run[0];
    const first = firstIteration === undefined ? undefined : frameOf(setup, end, frame, reads, firstIteration, undefined);
    const marks = { problems: problems.length, logs: logs.length };
    const nodes = blockNodes(block, first);
    const wiring = wiringOf(block);
    const cached = cacheOf(endNode);
    const context = frame?.key ?? "";

    const kept = slotOf(cached.loops, context);
    if (kept !== undefined && loopUnchanged(kept, setup, wiring, nodes, frame)) {
      // What the check cooked of the block is the first iteration's, which the kept problems and logs hold already.
      removeFrom(problems, marks.problems, (problem) => holds(block, problem.path));
      removeFrom(logs, marks.logs, (log) => holds(block, log.path));
      problems.push(...kept.problems);
      logs.push(...kept.logs);
      for (let f = frame; f !== undefined; f = f.parent) for (const [name, geometry] of kept.reads.stash) f.reads.stash.set(name, geometry);
      return kept.result;
    }

    const results: Geometry[] = [];
    let previous: Geometry | undefined;
    for (const iteration of run) {
      const inner = first !== undefined && results.length === 0 ? first : frameOf(setup, end, frame, reads, iteration, previous);
      previous = cookNode(body.node, inner).geometry;
      results.push(previous);
    }
    const gathered = gatherResults(setup.endParms.parms, results, setup.beginInput);
    const result: OperationResult = { geometry: gathered.geometry, problems: [...setup.planEntry.plan.problems, ...gathered.problems], log: [] };
    const entry: LoopEntry = {
      endParms: setup.endParms,
      beginInput: setup.beginInput,
      source: setup.source,
      method: setup.method,
      wiring,
      nodes,
      reads,
      result,
      problems: problems.slice(marks.problems).filter((problem) => holds(block, problem.path)),
      logs: logs.slice(marks.logs).filter((log) => holds(block, log.path)),
    };
    cached.loops = withSlot(cached.loops, context, entry, frame?.first ?? true);
    return result;
  }

  /** The stashed geometry under `name`, or why there is none. */
  function loadStashed(name: string, missing: string | undefined, frame: Frame | undefined): OperationResult {
    if (name === "") return failed("Cache Name is empty", NOTHING_STASHED);
    const geometry = stashed(name, frame);
    if (geometry === undefined) return failed(missing ?? `nothing is cached under '${name}' yet`, NOTHING_STASHED);
    return { geometry, problems: [], log: [] };
  }

  /** A Block Begin or Metadata cooked from outside its loop: the first iteration that runs. */
  function cookOutsideLoop(path: Path, role: "begin" | "meta", frame: Frame | undefined): OperationResult {
    const link = linkedEnd(graph, path, operationOf);
    if ("problem" in link) return failed(link.problem, role === "begin" ? (inputOf(path, 0, frame) ?? emptyGeometry()) : emptyGeometry());
    const endNode = graph.nodes[link.end];
    if (endNode === undefined) return failed(`there is no node ${link.end}`);
    const setup = setUpLoop(link.end, endNode, frame);
    if ("problem" in setup) return failed(setup.problem);
    const iteration = setup.planEntry.plan.run[0] ?? 0;
    return cleanOf(role === "begin" ? beginOutput(setup, iteration, undefined) : metaOutput(setup, iteration));
  }

  const source = forwardedSource(graph, { node: target, output: 0 });
  if (source === undefined) return { geometry: undefined, node: undefined, cache: next, problems, logs };
  const result = cookNode(source.node, undefined);
  return { geometry: result.geometry, node: source.node, cache: next, problems: uniqueProblems(problems), logs: joinedLogs(logs) };
}

/** What an unwired Block Begin starts from: one shared object, so loops over nothing stay cache hits. */
const NOTHING_WIRED: Geometry = emptyGeometry();

function holds(block: CookBlock, path: Path): boolean {
  return block.body.has(path) || block.begin === path || block.metas.has(path);
}

function sameBlockNodes(a: readonly BlockNodeState[], b: readonly BlockNodeState[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as BlockNodeState;
    const y = b[i] as BlockNodeState;
    if (x.path !== y.path || x.node !== y.node) return false;
    if (x.parms === undefined || y.parms === undefined ? x.parms !== y.parms : !sameNodeParms(x.parms, y.parms)) return false;
  }
  return true;
}

/** Removes the items from `start` on that match, keeping the order of the rest. */
function removeFrom<T>(items: T[], start: number, matches: (item: T) => boolean): void {
  const kept = items.slice(start).filter((item) => !matches(item));
  items.length = start;
  items.push(...kept);
}

function cleanOf(geometry: Geometry): OperationResult {
  return { geometry, problems: [], log: [] };
}

/** Each problem once: a loop's body reports its problems in every iteration. */
function uniqueProblems(problems: readonly CookProblem[]): CookProblem[] {
  const seen = new Set<string>();
  return problems.filter((problem) => {
    const key = `${problem.path}\u0000${problem.severity}\u0000${problem.message}\u0000${JSON.stringify(problem.range ?? null)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** One log per node: a loop's body prints in every iteration, in order. */
function joinedLogs(logs: readonly CookLog[]): CookLog[] {
  const byPath = new Map<Path, string[]>();
  for (const log of logs) {
    const lines = byPath.get(log.path);
    if (lines === undefined) byPath.set(log.path, [...log.lines]);
    else lines.push(...log.lines);
  }
  return [...byPath].map(([path, lines]) => ({ path, lines }));
}

function withPath(path: Path, problem: OperationProblem): CookProblem {
  return problem.range === undefined
    ? { path, severity: problem.severity, message: problem.message }
    : { path, severity: problem.severity, message: problem.message, range: problem.range };
}
