import { applyTransaction, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypeRefOf, nodeTypes } from "../adapter/index.js";
import { EMPTY_COOK_CACHE, EMPTY_STASH } from "../cook/index.js";
import { cookDisplay } from "./cookDisplay.js";
import { INITIAL_SOURCE, INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";
import { opensFile, pressButton } from "./pressButton.js";

function edit(graph: Graph, commands: readonly Command[]): Graph {
  const result = applyTransaction(graph, commands, nodeTypes);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.graph;
}

/** Test Geometry → File Cache (display) beside the initial wrangle. */
function withCache(cachename: string): Graph {
  return edit(initialGraph(nodeTypes), [
    { type: "node/create", nodeType: nodeTypeRefOf("filecache"), parent: "/", name: "filecache1", parms: { cachename }, flags: { display: true } },
    { type: "wire/connect", from: { node: INITIAL_SOURCE, output: 0 }, to: { node: "/filecache1", input: 0 } },
  ]);
}

const save = { path: "/filecache1", parm: "savetocache" };

describe("pressButton", () => {
  it("Save to Cache stores the input, which the node then loads", () => {
    const graph = withCache("shape");
    const outcome = pressButton(graph, save, EMPTY_COOK_CACHE, EMPTY_STASH);
    expect(outcome?.problems).toEqual([]);
    const stored = outcome?.stash.get("shape");
    expect(stored?.points.count).toBe(9);
    const loaded = edit(graph, [{ type: "parm/set", path: "/filecache1", parm: "loadfromcache", value: true }]);
    const cooked = cookDisplay(loaded, "/", outcome?.cache ?? EMPTY_COOK_CACHE, outcome?.stash);
    expect(cooked.problems).toEqual([]);
    expect(cooked.geometry).toBe(stored);
  });

  it("an empty Cache Name keeps the stash and reports a problem on the node", () => {
    const outcome = pressButton(withCache(""), save, EMPTY_COOK_CACHE, EMPTY_STASH);
    expect(outcome?.stash).toBe(EMPTY_STASH);
    expect(outcome?.problems).toEqual([{ path: "/filecache1", severity: "error", message: "Cache Name is empty" }]);
  });

  it("leaves other buttons and nodes alone", () => {
    expect(pressButton(withCache("shape"), { path: "/filecache1", parm: "other" }, EMPTY_COOK_CACHE, EMPTY_STASH)).toBeUndefined();
    expect(pressButton(withCache("shape"), { path: INITIAL_WRANGLE, parm: "savetocache" }, EMPTY_COOK_CACHE, EMPTY_STASH)).toBeUndefined();
  });
});

describe("opensFile", () => {
  it("is a File node's Open File… only", () => {
    const graph = edit(withCache("x"), [{ type: "node/create", nodeType: nodeTypeRefOf("file"), parent: "/", name: "file1", parms: {} }]);
    expect(opensFile(graph, { path: "/file1", parm: "openfile" })).toBe(true);
    expect(opensFile(graph, { path: "/filecache1", parm: "openfile" })).toBe(false);
    expect(opensFile(graph, save)).toBe(false);
    expect(opensFile(graph, { path: "/missing", parm: "openfile" })).toBe(false);
  });

  it("leaves Open File… to the app: pressButton does not handle it", () => {
    const graph = edit(withCache("x"), [{ type: "node/create", nodeType: nodeTypeRefOf("file"), parent: "/", name: "file1", parms: {} }]);
    expect(pressButton(graph, { path: "/file1", parm: "openfile" }, EMPTY_COOK_CACHE, EMPTY_STASH)).toBeUndefined();
  });
});
