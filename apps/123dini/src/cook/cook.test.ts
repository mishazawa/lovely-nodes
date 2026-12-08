import {
  DOT_TYPE,
  SUBNET_INPUT_TYPE,
  SUBNET_TYPE,
  applyTransaction,
  coreNodeTypes,
  createRegistry,
  emptyGraph,
  type Command,
  type Graph,
  type NodeType,
  type NodeTypeRef,
  type ParmValue,
} from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { cubeFixture, linePointsFixture, positions, withAttribute, createAttribute } from "../geometry/index.js";
import { attribWrangle, fileCache, merge, switchOperation, testGeometry, type Operation, type OperationDeclaration } from "../operations/index.js";
import { EMPTY_COOK_CACHE, cook, type CookCache, type GeometryStash } from "./cook.js";
import { freezeLocked, lockedName } from "./lock.js";
import { saveToStash } from "./saveToStash.js";

/** Every operation run, as the `tag` parm of the node that ran. */
let calls: string[] = [];

const sourceDeclaration: OperationDeclaration = {
  name: "source",
  label: "Source",
  description: "Points along X.",
  inputs: [],
  parms: [
    { name: "tag", label: "Tag", kind: "string", default: "", help: "Names the node in `calls`." },
    { name: "n", label: "Count", kind: "int", default: 3, help: "How many points." },
  ],
};

const source: Operation = {
  declaration: sourceDeclaration,
  run(_inputs, parms) {
    calls.push(String(parms["tag"]));
    return { geometry: linePointsFixture(Number(parms["n"])), problems: [], log: [] };
  },
};

const liftDeclaration: OperationDeclaration = {
  name: "lift",
  label: "Lift",
  description: "Adds a detail attribute `lift` holding the parm.",
  inputs: [
    { label: "In", required: true },
    { label: "Extra", required: false },
  ],
  parms: [
    { name: "tag", label: "Tag", kind: "string", default: "", help: "Names the node in `calls`." },
    { name: "dy", label: "Lift", kind: "float", default: 0, help: "The value written." },
  ],
};

const lift: Operation = {
  declaration: liftDeclaration,
  run(inputs, parms) {
    calls.push(String(parms["tag"]));
    const input = inputs[0];
    if (input === undefined) throw new Error("the cook ran lift without its required input");
    return { geometry: withAttribute(input, "detail", "lift", createAttribute("float", 1, [Number(parms["dy"])])), problems: [], log: [] };
  },
};

const OPERATIONS: Readonly<Record<NodeTypeRef, Operation>> = {
  "test::source::v1": source,
  "test::lift::v1": lift,
  "sop::attribwrangle::v1": attribWrangle,
  "sop::testgeometry::v1": testGeometry,
  "sop::filecache::v1": fileCache,
  "sop::merge::v1": merge,
  "sop::switch::v1": switchOperation,
};

const operationOf = (ref: NodeTypeRef): Operation | undefined => OPERATIONS[ref];

/** Just enough of a node type for core to create nodes and wires; the adapter's real mapping is tested in adapter. */
function nodeTypeOf(ref: NodeTypeRef, declaration: OperationDeclaration): NodeType {
  return {
    type: ref,
    inputs: declaration.inputs.map(() => ({ accepts: ["geometry"] })),
    ...(declaration.multiInput === undefined ? {} : { multiInput: { accepts: ["geometry"], min: declaration.multiInput.min } }),
    outputs: [{ type: "geometry" }],
    minInputs: declaration.inputs.filter((input) => input.required).length,
    parms: declaration.parms.map((parm) => ({ name: parm.name, type: parm.kind, default: parm.default })),
  };
}

const types = createRegistry([
  ...Object.entries(OPERATIONS).map(([ref, operation]) => nodeTypeOf(ref, operation.declaration)),
  ...coreNodeTypes,
]);

function edit(graph: Graph, commands: readonly Command[]): Graph {
  const result = applyTransaction(graph, commands, types);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return result.graph;
}

function create(name: string, nodeType: NodeTypeRef, parms: Record<string, ParmValue> = {}, parent = "/"): Command {
  return { type: "node/create", nodeType, parent, name, parms };
}

function wire(from: string, to: string, input = 0): Command {
  return { type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input } };
}

function setParm(path: string, parm: string, value: ParmValue): Command {
  return { type: "parm/set", path, parm, value };
}

/** /src → /a → /b (display), and /other on its own. */
function chain(): Graph {
  return edit(emptyGraph(), [
    create("src", "test::source::v1", { tag: "src" }),
    create("a", "test::lift::v1", { tag: "a", dy: 1 }),
    create("b", "test::lift::v1", { tag: "b", dy: 2 }),
    create("other", "test::source::v1", { tag: "other" }),
    wire("/src", "/a"),
    wire("/a", "/b"),
    { type: "flag/set", path: "/b", flag: "display", value: true },
  ]);
}

function cookAgain(graph: Graph, cache: CookCache) {
  calls = [];
  return cook(graph, "/b", cache, operationOf);
}

describe("cook: the cache", () => {
  it("cooks upstream first, each node once", () => {
    const first = cookAgain(chain(), EMPTY_COOK_CACHE);
    expect(calls).toEqual(["src", "a", "b"]);
    expect(first.node).toBe("/b");
    expect(first.problems).toEqual([]);
    expect(first.geometry?.points.count).toBe(3);
  });

  it("recomputes nothing when nothing changed", () => {
    const graph = chain();
    const first = cookAgain(graph, EMPTY_COOK_CACHE);
    const second = cookAgain(graph, first.cache);
    expect(calls).toEqual([]);
    expect(second.geometry).toBe(first.geometry);
  });

  it("a parm change recomputes that node and what is downstream of it, nothing else", () => {
    const graph = chain();
    const first = cookAgain(graph, EMPTY_COOK_CACHE);
    cookAgain(edit(graph, [setParm("/a", "dy", 5)]), first.cache);
    expect(calls).toEqual(["a", "b"]);
  });

  it("a change outside what the target reads recomputes nothing", () => {
    const graph = chain();
    const first = cookAgain(graph, EMPTY_COOK_CACHE);
    cookAgain(edit(graph, [setParm("/other", "n", 7)]), first.cache);
    expect(calls).toEqual([]);
  });

  it("a rename keeps the cached results", () => {
    const graph = chain();
    const first = cookAgain(graph, EMPTY_COOK_CACHE);
    cookAgain(edit(graph, [{ type: "node/rename", path: "/a", name: "renamed" }]), first.cache);
    expect(calls).toEqual([]);
  });

  it("drops the entries of deleted nodes", () => {
    const graph = chain();
    const first = cookAgain(graph, EMPTY_COOK_CACHE);
    expect(first.cache.size).toBe(3);
    const second = cookAgain(edit(graph, [{ type: "node/delete", path: "/src" }]), first.cache);
    expect(second.cache.size).toBe(2);
  });
});

describe("cook: what the target stands for", () => {
  it("a bypassed target shows what reaches its input 0", () => {
    const graph = edit(chain(), [{ type: "flag/set", path: "/b", flag: "bypass", value: true }]);
    const result = cookAgain(graph, EMPTY_COOK_CACHE);
    expect(result.node).toBe("/a");
    expect(calls).toEqual(["src", "a"]);
  });

  it("looks through a bypassed node and a dot upstream", () => {
    const graph = edit(emptyGraph(), [
      create("src", "test::source::v1", { tag: "src", n: 4 }),
      create("skip", "test::lift::v1", { tag: "skip" }),
      create("dot", DOT_TYPE),
      create("b", "test::lift::v1", { tag: "b" }),
      wire("/src", "/skip"),
      wire("/skip", "/dot"),
      wire("/dot", "/b"),
      { type: "flag/set", path: "/skip", flag: "bypass", value: true },
    ]);
    const result = cookAgain(graph, EMPTY_COOK_CACHE);
    expect(calls).toEqual(["src", "b"]);
    expect(result.geometry?.points.count).toBe(4);
  });

  it("a subnet stands for its display node inside, reading the subnet's input", () => {
    const graph = edit(emptyGraph(), [
      create("src", "test::source::v1", { tag: "src", n: 2 }),
      create("net", SUBNET_TYPE),
      create("in", SUBNET_INPUT_TYPE, { input: 1 }, "/net"),
      create("inner", "test::lift::v1", { tag: "inner" }, "/net"),
      wire("/src", "/net"),
      wire("/net/in", "/net/inner"),
      { type: "flag/set", path: "/net/inner", flag: "display", value: true },
    ]);
    const result = cook(graph, "/net", EMPTY_COOK_CACHE, operationOf);
    expect(result.node).toBe("/net/inner");
    expect(result.geometry?.points.count).toBe(2);
  });

  it("a target that stands for nothing gives no geometry and no problem", () => {
    const graph = edit(emptyGraph(), [create("dot", DOT_TYPE)]);
    const result = cook(graph, "/dot", EMPTY_COOK_CACHE, operationOf);
    expect(result.geometry).toBeUndefined();
    expect(result.problems).toEqual([]);
  });
});

describe("cook: problems", () => {
  it("a missing required input is a problem on the node, which outputs empty geometry", () => {
    const graph = edit(chain(), [{ type: "wire/disconnect", to: { node: "/a", input: 0 } }]);
    const result = cookAgain(graph, EMPTY_COOK_CACHE);
    expect(calls).toEqual(["b"]);
    expect(result.problems).toEqual([{ path: "/a", severity: "error", message: "input 1 (In) is not connected" }]);
    expect(result.geometry?.points.count).toBe(0);
  });

  it("a parm expression that does not evaluate is a problem on the node; its input passes through", () => {
    const graph = edit(chain(), [setParm("/a", "dy", { expr: "1 +" })]);
    const result = cookAgain(graph, EMPTY_COOK_CACHE);
    expect(calls).toEqual(["src", "b"]);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]?.path).toBe("/a");
    expect(result.problems[0]?.message).toMatch(/^parm 'dy': expression "1 \+": /);
  });

  it("an unknown node type is a problem on the node", () => {
    const graph: Graph = { nodes: { "/x": { type: "sop::nothing::v1", parms: {}, flags: { display: true } } }, wires: [] };
    const result = cook(graph, "/x", EMPTY_COOK_CACHE, operationOf);
    expect(result.problems).toEqual([{ path: "/x", severity: "error", message: "unknown node type sop::nothing::v1" }]);
  });

  it("a wrangle's compile error comes back with the node path and the snippet position; the input passes through", () => {
    const graph = edit(emptyGraph(), [
      create("geo", "sop::testgeometry::v1", { shape: "quad" }),
      create("wrangle", "sop::attribwrangle::v1", { snippet: "@P.y = 1;\n@P.y = nope;" }),
      wire("/geo", "/wrangle"),
    ]);
    const result = cook(graph, "/wrangle", EMPTY_COOK_CACHE, operationOf);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({ path: "/wrangle", severity: "error", range: { start: { line: 2, column: 8 } } });
    expect(Array.from(positions(result.geometry ?? linePointsFixture(0)).values)).toEqual(
      Array.from(positions(testGeometry.run([], { shape: "quad" }).geometry).values),
    );
  });

  it("collects printf output per node, and a cache hit keeps it", () => {
    const graph = edit(emptyGraph(), [
      create("geo", "sop::testgeometry::v1", { shape: "cube" }),
      create("wrangle", "sop::attribwrangle::v1", { class: "detail", snippet: 'printf("%d points\\n", @numpt);' }),
      wire("/geo", "/wrangle"),
    ]);
    const first = cook(graph, "/wrangle", EMPTY_COOK_CACHE, operationOf);
    expect(first.logs).toEqual([{ path: "/wrangle", lines: ["8 points"] }]);
    const second = cook(graph, "/wrangle", first.cache, operationOf);
    expect(second.logs).toEqual(first.logs);
  });
});

/** The `lift` detail value of a cooked geometry. */
function liftOf(result: ReturnType<typeof cookAgain>): number | undefined {
  const attribute = result.geometry?.detail.attributes.get("lift");
  return attribute === undefined || attribute.type !== "float" ? undefined : attribute.values[0];
}

describe("cook: parm expressions", () => {
  /** chain(), with /a's lift reading /other's count. */
  function referencing(): Graph {
    return edit(chain(), [setParm("/a", "dy", { expr: "(ch ../other/n) * 2 + 0.5" })]);
  }

  it("evaluates (ch path) to the referenced parm's value", () => {
    const result = cookAgain(referencing(), EMPTY_COOK_CACHE);
    expect(result.problems).toEqual([]);
    expect(liftOf(result)).toBe(2); // /b lifts by its own 2; /a's 6.5 is below it
    const a = cook(referencing(), "/a", EMPTY_COOK_CACHE, operationOf);
    expect(liftOf(a)).toBe(6.5);
  });

  it("a change to the referenced parm recomputes the referencing node and what is downstream, though neither changed", () => {
    const graph = referencing();
    const first = cookAgain(graph, EMPTY_COOK_CACHE);
    cookAgain(edit(graph, [setParm("/other", "n", 5)]), first.cache);
    expect(calls).toEqual(["a", "b"]);
  });

  it("a change elsewhere, even on the referenced node, recomputes nothing", () => {
    const graph = referencing();
    const first = cookAgain(graph, EMPTY_COOK_CACHE);
    cookAgain(edit(graph, [setParm("/other", "tag", "renamed tag")]), first.cache);
    expect(calls).toEqual([]);
  });

  it("a rename of the referenced node keeps the reference working (lovely-nodes rewrites the path)", () => {
    const graph = edit(referencing(), [{ type: "node/rename", path: "/other", name: "counts" }]);
    expect(graph.nodes["/a"]?.parms["dy"]).toEqual({ expr: "(ch ../counts/n) * 2 + 0.5" });
    const a = cook(graph, "/a", EMPTY_COOK_CACHE, operationOf);
    expect(a.problems).toEqual([]);
    expect(liftOf(a)).toBe(6.5);
  });

  it("a deleted referenced node is a problem on the referencing node", () => {
    const graph = edit(referencing(), [{ type: "node/delete", path: "/other" }]);
    const result = cookAgain(graph, EMPTY_COOK_CACHE);
    expect(result.problems).toEqual([
      { path: "/a", severity: "error", message: "parm 'dy': (ch ../other/n): there is no node /other" },
    ]);
  });
});

describe("cook: a node loading from the stash (File Cache)", () => {
  /** /src → /a → /fc → /b (display). */
  function cached(load: boolean, cachename = "frozen"): Graph {
    return edit(emptyGraph(), [
      create("src", "test::source::v1", { tag: "src" }),
      create("a", "test::lift::v1", { tag: "a", dy: 1 }),
      create("fc", "sop::filecache::v1", { loadfromcache: load, cachename }),
      create("b", "test::lift::v1", { tag: "b", dy: 2 }),
      wire("/src", "/a"),
      wire("/a", "/fc"),
      wire("/fc", "/b"),
      { type: "flag/set", path: "/b", flag: "display", value: true },
    ]);
  }

  function cookWith(graph: Graph, cache: CookCache, stash: GeometryStash, target = "/b") {
    calls = [];
    return cook(graph, target, cache, operationOf, stash);
  }

  const frozen = cubeFixture();
  const stash: GeometryStash = new Map([["frozen", frozen]]);
  const EMPTY_STASH_FOR_TEST: GeometryStash = new Map();

  it("off: passes its input through and cooks what is above it", () => {
    const graph = cached(false);
    const result = cookWith(graph, EMPTY_COOK_CACHE, stash, "/fc");
    expect(calls).toEqual(["src", "a"]);
    const a = cookWith(graph, result.cache, stash, "/a");
    expect(result.geometry).toBe(a.geometry);
  });

  it("on: outputs the stashed geometry and cooks nothing above it", () => {
    const result = cookWith(cached(true), EMPTY_COOK_CACHE, stash, "/fc");
    expect(calls).toEqual([]);
    expect(result.geometry).toBe(frozen);
    expect(result.problems).toEqual([]);
  });

  it("on: the nodes below cook once, then stay cache hits", () => {
    const graph = cached(true);
    const first = cookWith(graph, EMPTY_COOK_CACHE, stash);
    expect(calls).toEqual(["b"]);
    expect(first.geometry?.points.count).toBe(frozen.points.count);
    cookWith(graph, first.cache, stash);
    expect(calls).toEqual([]);
  });

  it("on: a parm change above it recomputes nothing", () => {
    const graph = cached(true);
    const first = cookWith(graph, EMPTY_COOK_CACHE, stash);
    cookWith(edit(graph, [setParm("/a", "dy", 5), setParm("/src", "n", 9)]), first.cache, stash);
    expect(calls).toEqual([]);
  });

  it("on: problems above it are not reported, since nothing there cooks", () => {
    const graph = edit(cached(true), [{ type: "wire/disconnect", to: { node: "/a", input: 0 } }]);
    const result = cookWith(graph, EMPTY_COOK_CACHE, stash);
    expect(result.problems).toEqual([]);
  });

  it("a new geometry in the stash recomputes the nodes below", () => {
    const graph = cached(true);
    const first = cookWith(graph, EMPTY_COOK_CACHE, stash);
    cookWith(graph, first.cache, new Map([["frozen", linePointsFixture(2)]]));
    expect(calls).toEqual(["b"]);
  });

  it("turning it off again reuses the cached results above it", () => {
    const graphOff = cached(false);
    const off = cookWith(graphOff, EMPTY_COOK_CACHE, stash);
    const graphOn = edit(graphOff, [setParm("/fc", "loadfromcache", true)]);
    const on = cookWith(graphOn, off.cache, stash);
    expect(calls).toEqual(["b"]);
    cookWith(edit(graphOn, [setParm("/fc", "loadfromcache", false)]), on.cache, stash);
    expect(calls).toEqual(["b"]);
  });

  it("on with nothing under its name: an error on the node and an empty geometry", () => {
    const result = cookWith(cached(true, "missing"), EMPTY_COOK_CACHE, stash, "/fc");
    expect(calls).toEqual([]);
    expect(result.geometry?.points.count).toBe(0);
    expect(result.problems).toEqual([{ path: "/fc", severity: "error", message: "nothing is cached under 'missing' yet" }]);
  });

  it("on with an empty Cache Name: an error on the node", () => {
    const result = cookWith(cached(true, ""), EMPTY_COOK_CACHE, stash, "/fc");
    expect(result.problems).toEqual([{ path: "/fc", severity: "error", message: "Cache Name is empty" }]);
  });

  it("Save to Cache stores what reaches the input, reusing the cook cache, in a new stash", () => {
    const graph = cached(false);
    const first = cookWith(graph, EMPTY_COOK_CACHE, EMPTY_STASH_FOR_TEST);
    calls = [];
    const saved = saveToStash(graph, "/fc", first.cache, operationOf, EMPTY_STASH_FOR_TEST);
    expect(calls).toEqual([]);
    if (saved.type !== "saved") throw new Error(saved.problem.message);
    expect(saved.name).toBe("frozen");
    expect(EMPTY_STASH_FOR_TEST.size).toBe(0);
    const a = cookWith(graph, saved.cache, saved.stash, "/a");
    expect(saved.stash.get("frozen")).toBe(a.geometry);
  });

  it("after saving, loading gives the saved geometry and ignores later edits above", () => {
    const graph = cached(false);
    calls = [];
    const saved = saveToStash(graph, "/fc", EMPTY_COOK_CACHE, operationOf, EMPTY_STASH_FOR_TEST);
    if (saved.type !== "saved") throw new Error(saved.problem.message);
    expect(calls).toEqual(["src", "a"]);
    const loaded = edit(graph, [setParm("/fc", "loadfromcache", true), setParm("/src", "n", 9)]);
    const result = cookWith(loaded, saved.cache, saved.stash, "/fc");
    expect(calls).toEqual([]);
    expect(result.geometry).toBe(saved.stash.get("frozen"));
    expect(result.geometry?.points.count).toBe(3);
  });

  it("saving while loading cooks the input anyway and replaces the stored geometry", () => {
    const graph = edit(cached(true), [setParm("/src", "n", 6)]);
    calls = [];
    const saved = saveToStash(graph, "/fc", EMPTY_COOK_CACHE, operationOf, stash);
    if (saved.type !== "saved") throw new Error(saved.problem.message);
    expect(calls).toEqual(["src", "a"]);
    expect(saved.stash.get("frozen")?.points.count).toBe(6);
    expect(stash.get("frozen")).toBe(frozen);
  });

  it("saving is a problem on the node with an empty name, no input, or a node that does not cache", () => {
    const message = (result: ReturnType<typeof saveToStash>) => (result.type === "problem" ? result.problem.message : "saved");
    expect(message(saveToStash(cached(false, ""), "/fc", EMPTY_COOK_CACHE, operationOf, stash))).toBe("Cache Name is empty");
    const unwired = edit(cached(false), [{ type: "wire/disconnect", to: { node: "/fc", input: 0 } }]);
    expect(message(saveToStash(unwired, "/fc", EMPTY_COOK_CACHE, operationOf, stash))).toBe("nothing to save: input 1 is not connected");
    expect(message(saveToStash(cached(false), "/a", EMPTY_COOK_CACHE, operationOf, stash))).toBe("/a does not save to a cache");
  });

  it("without a stash, as the app passed none, loading is the missing-name error", () => {
    calls = [];
    const result = cook(cached(true), "/fc", EMPTY_COOK_CACHE, operationOf);
    expect(calls).toEqual([]);
    expect(result.problems[0]?.message).toBe("nothing is cached under 'frozen' yet");
  });
});

describe("cook: a multi-input", () => {
  /** /s1 … /s5 (1 … 5 points each) all wired into /m, a Merge, in order. */
  function fiveIntoMerge(): Graph {
    const commands: Command[] = [create("m", "sop::merge::v1")];
    for (let i = 1; i <= 5; i++) {
      commands.push(create(`s${i}`, "test::source::v1", { tag: `s${i}`, n: i }));
      commands.push(wire(`/s${i}`, "/m", i - 1));
    }
    return edit(emptyGraph(), commands);
  }

  /** How many points each merged input brought, read back from the merged x positions (each source restarts at 0). */
  function runLengths(graph: Graph, cache: CookCache = EMPTY_COOK_CACHE) {
    calls = [];
    const result = cook(graph, "/m", cache, operationOf);
    const p = result.geometry === undefined ? new Float32Array(0) : positions(result.geometry).values;
    const lengths: number[] = [];
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] === 0) lengths.push(0);
      lengths[lengths.length - 1]! += 1;
    }
    return { lengths, result };
  }

  it("cooks every wire, in wire order", () => {
    const { lengths, result } = runLengths(fiveIntoMerge());
    expect(result.problems).toEqual([]);
    expect(lengths).toEqual([1, 2, 3, 4, 5]);
  });

  it("follows a reorder of the wires", () => {
    const graph = edit(fiveIntoMerge(), [{ type: "wire/reorder", node: "/m", from: 4, to: 0 }]);
    expect(runLengths(graph).lengths).toEqual([5, 1, 2, 3, 4]);
  });

  it("recooks the merge, and nothing upstream, when a middle wire is disconnected", () => {
    const graph = fiveIntoMerge();
    const first = runLengths(graph);
    calls = [];
    const after = runLengths(edit(graph, [{ type: "wire/disconnect", to: { node: "/m", input: 2 } }]), first.result.cache);
    expect(after.lengths).toEqual([1, 2, 4, 5]);
    expect(calls).toEqual([]);
  });

  it("keeps its result while nothing changes, and outputs nothing with no wires", () => {
    const graph = fiveIntoMerge();
    const first = runLengths(graph);
    const second = runLengths(graph, first.result.cache);
    expect(second.result.geometry).toBe(first.result.geometry);
    expect(calls).toEqual([]);
    expect(runLengths(edit(emptyGraph(), [create("m", "sop::merge::v1")])).result.geometry?.points.count).toBe(0);
  });
});

describe("cook: inputs an operation does not use (ADR 0017)", () => {
  /** Three sources of 1, 2 and 3 points into a Switch with Select Input `index`. */
  function switched(index: number): Graph {
    return edit(emptyGraph(), [
      create("s0", "test::source::v1", { tag: "s0", n: 1 }),
      create("s1", "test::source::v1", { tag: "s1", n: 2 }),
      create("s2", "test::source::v1", { tag: "s2", n: 3 }),
      create("sw", "sop::switch::v1", { input: index }),
      wire("/s0", "/sw", 0),
      wire("/s1", "/sw", 1),
      wire("/s2", "/sw", 2),
      { type: "flag/set", path: "/sw", flag: "display", value: true },
    ]);
  }

  it("cooks only the input the Switch passes on", () => {
    calls = [];
    const result = cook(switched(1), "/sw", EMPTY_COOK_CACHE, operationOf);
    expect(calls).toEqual(["s1"]);
    expect(result.geometry?.points.count).toBe(2);
    expect(result.problems).toEqual([]);
  });

  it("cooks the newly chosen input when Select Input changes, and clamps past the last wire", () => {
    const first = cook(switched(1), "/sw", EMPTY_COOK_CACHE, operationOf);
    calls = [];
    const changed = cook(edit(switched(1), [setParm("/sw", "input", 7)]), "/sw", first.cache, operationOf);
    expect(calls).toEqual(["s2"]);
    expect(changed.geometry?.points.count).toBe(3);
  });
});

describe("cook: a locked node (Lock flag)", () => {
  /** /src → /a → /b (display), /a locked or not. */
  function chain(locked: boolean): Graph {
    return edit(emptyGraph(), [
      create("src", "test::source::v1", { tag: "src" }),
      create("a", "test::lift::v1", { tag: "a", dy: 1 }),
      create("b", "test::lift::v1", { tag: "b", dy: 2 }),
      wire("/src", "/a"),
      wire("/a", "/b"),
      { type: "flag/set", path: "/b", flag: "display", value: true },
      ...(locked ? [{ type: "flag/set", path: "/a", flag: "lock", value: true } as const] : []),
    ]);
  }

  it("with nothing frozen yet, cooks as usual", () => {
    calls = [];
    const result = cook(chain(true), "/b", EMPTY_COOK_CACHE, operationOf);
    expect(calls).toEqual(["src", "a", "b"]);
    expect(result.problems).toEqual([]);
  });

  it("freezing keeps what the node cooks to now, and the same stash when nothing changes", () => {
    const graph = chain(true);
    const first = cook(graph, "/a", EMPTY_COOK_CACHE, operationOf);
    calls = [];
    const frozen = freezeLocked(graph, first.cache, operationOf, new Map());
    expect(calls).toEqual([]);
    expect(frozen.stash.get(lockedName("/a"))).toBe(first.geometry);
    expect(freezeLocked(graph, frozen.cache, operationOf, frozen.stash).stash).toBe(frozen.stash);
  });

  it("outputs the frozen geometry: a parm change above or on it recomputes nothing", () => {
    const graph = chain(true);
    const frozen = freezeLocked(graph, EMPTY_COOK_CACHE, operationOf, new Map());
    const first = cook(graph, "/b", frozen.cache, operationOf, frozen.stash);
    calls = [];
    const edited = edit(graph, [setParm("/src", "n", 9), setParm("/a", "dy", 5)]);
    const again = cook(edited, "/b", first.cache, operationOf, freezeLocked(edited, first.cache, operationOf, frozen.stash).stash);
    expect(calls).toEqual([]);
    expect(again.geometry).toBe(first.geometry);
  });

  it("unlocking drops the frozen geometry and the node follows its inputs again", () => {
    const graph = chain(true);
    const frozen = freezeLocked(graph, EMPTY_COOK_CACHE, operationOf, new Map());
    const unlocked = edit(graph, [setParm("/src", "n", 9), { type: "flag/set", path: "/a", flag: "lock", value: false }]);
    const thawed = freezeLocked(unlocked, frozen.cache, operationOf, frozen.stash);
    expect(thawed.stash.has(lockedName("/a"))).toBe(false);
    expect(cook(unlocked, "/b", thawed.cache, operationOf, thawed.stash).geometry?.points.count).toBe(9);
  });

  it("forgets every frozen geometry when another scene opens, and keeps other stash names", () => {
    const graph = chain(true);
    const stash = new Map([["frozen", cubeFixture()]]);
    const frozen = freezeLocked(graph, EMPTY_COOK_CACHE, operationOf, stash);
    const kept = frozen.stash.get(lockedName("/a"));
    const opened = edit(graph, [setParm("/src", "n", 7)]);
    const refrozen = freezeLocked(opened, frozen.cache, operationOf, frozen.stash, true);
    expect(refrozen.stash.get(lockedName("/a"))).not.toBe(kept);
    expect(refrozen.stash.get(lockedName("/a"))?.points.count).toBe(7);
    expect(refrozen.stash.get("frozen")).toBe(stash.get("frozen"));
    expect(stash.size).toBe(1);
  });
});
