// The cook worker's session: graphs arrive as clones, geometry the main thread holds
// is not sent again, buffers go with a display geometry the viewport does not draw yet.
import { applyTransaction, type Command, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypeRefOf, nodeTypes } from "../adapter/index.js";
import { EMPTY_STASH, type GeometryStash } from "../cook/index.js";
import { positions } from "../geometry/index.js";
import type { CookReply, CookRequest, GeometryReply, PressReply } from "./cookProtocol.js";
import { buffersOf, createCookSession, type CookSession } from "./cookSession.js";
import { INITIAL_SOURCE, INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";

function edit(graph: Graph, commands: readonly Command[]): Graph {
  const result = applyTransaction(graph, commands, nodeTypes);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.graph;
}

let id = 0;
/** A cook request with the graph cloned, as postMessage delivers it. */
function cook(session: CookSession, graph: Graph, selected: string | null = null, fresh = false, scene = 0): CookReply {
  const request: CookRequest = { type: "cook", id: ++id, graph: structuredClone(graph), network: "/", selected, fresh, scene };
  const { reply } = session.handle(request);
  if (reply.type !== "cook") throw new Error(`expected a cook reply, got ${reply.type}`);
  return reply;
}

describe("cook session", () => {
  it("sends the display geometry with its buffers once, then only its key", () => {
    const session = createCookSession(EMPTY_STASH);
    const graph = initialGraph(nodeTypes);
    const first = cook(session, graph);
    expect(first.display).toBe(INITIAL_WRANGLE);
    expect(first.displayGeometry?.geometry?.points.count).toBe(9);
    expect(first.displayGeometry?.buffers?.trianglePositions.length).toBeGreaterThan(0);
    expect(first.sheetGeometry).toBe(first.displayGeometry);

    const again = cook(session, graph);
    expect(again.displayGeometry).toEqual({ key: first.displayGeometry?.key });
  });

  it("cooks a cloned graph from the cache: an unchanged node is not computed again", () => {
    const session = createCookSession(EMPTY_STASH);
    const graph = initialGraph(nodeTypes);
    const first = cook(session, graph);
    // A new wrangle snippet: the source stays a cache hit, so the sheet of the source keeps its key.
    const selected = cook(session, graph, INITIAL_SOURCE);
    const edited = edit(graph, [{ type: "parm/set", path: INITIAL_WRANGLE, parm: "snippet", value: "@P.y = 2;" }]);
    const after = cook(session, edited, INITIAL_SOURCE);
    expect(after.sheetGeometry).toEqual({ key: selected.sheetGeometry?.key });
    expect(after.displayGeometry?.key).not.toBe(first.displayGeometry?.key);
    const y = after.displayGeometry?.geometry === undefined ? [] : Array.from(positions(after.displayGeometry.geometry).values.filter((_, i) => i % 3 === 1));
    expect(new Set(y)).toEqual(new Set([2]));
  });

  it("sends the spreadsheet's geometry without buffers, and buffers when the display shows it", () => {
    const session = createCookSession(EMPTY_STASH);
    // Test Geometry and the wrangle into a Switch with the display flag, passing on the wrangle.
    const graph = edit(initialGraph(nodeTypes), [
      { type: "node/create", nodeType: nodeTypeRefOf("switch"), parent: "/", name: "switch1", parms: { input: 1 }, flags: { display: true } },
      { type: "wire/connect", from: { node: INITIAL_SOURCE, output: 0 }, to: { node: "/switch1", input: 0 } },
      { type: "wire/connect", from: { node: INITIAL_WRANGLE, output: 0 }, to: { node: "/switch1", input: 1 } },
    ]);
    cook(session, graph);
    const selected = cook(session, graph, INITIAL_SOURCE);
    expect(selected.sheet).toBe(INITIAL_SOURCE);
    expect(selected.sheetGeometry?.geometry).toBeDefined();
    expect(selected.sheetGeometry?.buffers).toBeUndefined();
    expect(selected.displayGeometry?.geometry).toBeUndefined();

    // The Switch now passes on the source: the same geometry the main thread holds, not yet drawn.
    const switched = edit(graph, [{ type: "parm/set", path: "/switch1", parm: "input", value: 0 }]);
    const shown = cook(session, switched, INITIAL_SOURCE);
    expect(shown.displayGeometry?.key).toBe(selected.sheetGeometry?.key);
    expect(shown.displayGeometry?.geometry).toBeUndefined();
    expect(shown.displayGeometry?.buffers).toBeDefined();
  });

  it("sends the templated nodes' wire when it changes, and none while it stays", () => {
    const session = createCookSession(EMPTY_STASH);
    const graph = initialGraph(nodeTypes);
    // Nothing templated: an empty wire once, so the viewport clears what it drew before.
    expect(cook(session, graph).templateLines).toHaveLength(0);
    expect(cook(session, graph).templateLines).toBeUndefined();
    const templated = edit(graph, [{ type: "flag/set", path: INITIAL_SOURCE, flag: "template", value: true }]);
    const first = cook(session, templated);
    expect(first.templateLines?.length).toBeGreaterThan(0);
    expect(cook(session, templated).templateLines).toBeUndefined();
    expect(cook(session, templated, null, true).templateLines).toEqual(first.templateLines);
    const off = edit(templated, [{ type: "flag/set", path: INITIAL_SOURCE, flag: "template", value: false }]);
    expect(cook(session, off).templateLines).toHaveLength(0);
  });

  it("sends everything again when asked for a fresh cook", () => {
    const session = createCookSession(EMPTY_STASH);
    const graph = initialGraph(nodeTypes);
    cook(session, graph);
    const fresh = cook(session, graph, null, true);
    expect(fresh.displayGeometry?.geometry).toBeDefined();
    expect(fresh.displayGeometry?.buffers).toBeDefined();
  });

  it("transfers new buffers only, never the geometry's own P", () => {
    const session = createCookSession(EMPTY_STASH);
    const { reply, transfer } = session.handle({ type: "cook", id: 1, graph: initialGraph(nodeTypes), network: "/", selected: null, fresh: false, scene: 0 });
    if (reply.type !== "cook" || reply.displayGeometry?.buffers === undefined || reply.displayGeometry.geometry === undefined) throw new Error("no buffers");
    expect(transfer).toEqual(buffersOf(reply.displayGeometry.buffers));
    expect(transfer).not.toContain(positions(reply.displayGeometry.geometry).values.buffer);
  });

  it("lists the selected node's group menus", () => {
    const session = createCookSession(EMPTY_STASH);
    const graph = edit(initialGraph(nodeTypes), [
      { type: "node/create", nodeType: nodeTypeRefOf("box"), parent: "/", name: "box1" },
      { type: "node/create", nodeType: nodeTypeRefOf("groupcreate"), parent: "/", name: "group1", parms: { groupname: "lid" } },
      { type: "node/create", nodeType: nodeTypeRefOf("blast"), parent: "/", name: "blast1" },
      { type: "wire/connect", from: { node: "/box1", output: 0 }, to: { node: "/group1", input: 0 } },
      { type: "wire/connect", from: { node: "/group1", output: 0 }, to: { node: "/blast1", input: 0 } },
    ]);
    const reply = cook(session, graph, "/blast1");
    expect(reply.menus?.path).toBe("/blast1");
    expect(reply.menus?.items.group?.map((item) => item.token)).toContain("lid");
    expect(cook(session, graph).menus).toBeUndefined();
  });

  it("answers a geometry request with the node's geometry and buffers", () => {
    const session = createCookSession(EMPTY_STASH);
    const { reply } = session.handle({ type: "geometry", id: 7, graph: initialGraph(nodeTypes), path: INITIAL_SOURCE });
    const geometry = reply as GeometryReply;
    expect(geometry.id).toBe(7);
    expect(geometry.geometry?.points.count).toBe(9);
    expect(geometry.buffers?.allPointPositions.length).toBe(27);
  });

  it("saves to the stash on Save to Cache and reports the change to store", () => {
    const changes: [GeometryStash, GeometryStash][] = [];
    const session = createCookSession(EMPTY_STASH, (before, after) => changes.push([before, after]));
    const graph = edit(initialGraph(nodeTypes), [
      { type: "node/create", nodeType: nodeTypeRefOf("filecache"), parent: "/", name: "filecache1", parms: { cachename: "shape" } },
      { type: "wire/connect", from: { node: INITIAL_SOURCE, output: 0 }, to: { node: "/filecache1", input: 0 } },
    ]);
    const { reply } = session.handle({ type: "press", id: 3, graph, press: { path: "/filecache1", parm: "savetocache" } });
    expect(reply as PressReply).toEqual({ type: "press", id: 3, handled: true, problems: [] });
    expect(session.stash().get("shape")?.points.count).toBe(9);
    expect(changes).toHaveLength(1);
    const other = session.handle({ type: "press", id: 4, graph, press: { path: INITIAL_SOURCE, parm: "anything" } }).reply;
    expect(other).toEqual({ type: "press", id: 4, handled: false, problems: [] });
  });

  it("freezes a locked node's geometry into the stash, keeps it while locked, and drops it for another scene", () => {
    const changes: [GeometryStash, GeometryStash][] = [];
    const session = createCookSession(EMPTY_STASH, (before, after) => changes.push([before, after]));
    const graph = edit(initialGraph(nodeTypes), [{ type: "flag/set", path: INITIAL_SOURCE, flag: "lock", value: true }]);
    const first = cook(session, graph);
    expect(session.stash().get(`lock:${INITIAL_SOURCE}`)?.points.count).toBe(9);
    expect(changes).toHaveLength(1);
    // A parm change above the display, on the locked node: the frozen geometry stays.
    const edited = edit(graph, [{ type: "parm/set", path: INITIAL_SOURCE, parm: "shape", value: "cube" }]);
    expect(cook(session, edited).displayGeometry).toEqual({ key: first.displayGeometry?.key });
    expect(changes).toHaveLength(1);
    // Another scene with the same path locked: frozen again from what it cooks to there.
    const opened = cook(session, edited, null, false, 1);
    expect(opened.displayGeometry?.key).not.toBe(first.displayGeometry?.key);
    expect(changes).toHaveLength(2);
    // Unlocked: dropped.
    cook(session, edit(edited, [{ type: "flag/set", path: INITIAL_SOURCE, flag: "lock", value: false }]), null, false, 1);
    expect(session.stash().has(`lock:${INITIAL_SOURCE}`)).toBe(false);
  });

  it("reads an imported file into the stash, and a File node of that name outputs it", () => {
    const changes: [GeometryStash, GeometryStash][] = [];
    const session = createCookSession(EMPTY_STASH, (before, after) => changes.push([before, after]));
    const graph = edit(initialGraph(nodeTypes), [
      { type: "node/create", nodeType: nodeTypeRefOf("file"), parent: "/", name: "file1", parms: { file: "tri.obj" }, flags: { display: true } },
    ]);
    const missing = cook(session, graph);
    expect(missing.problems.map((problem) => problem.message)).toEqual(["'tri.obj' is not read in this browser: press Open File… and pick it again"]);

    const imported = session.handle({ type: "import", id: 9, name: "tri.obj", text: "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\nf 1 2 8\n" }).reply;
    expect(imported).toEqual({ type: "import", id: 9, read: true, problems: ["skipped a face naming a point that does not exist"] });
    expect(changes).toHaveLength(1);
    const read = cook(session, graph);
    expect(read.problems).toEqual([]);
    expect(read.displayGeometry?.geometry?.primitives.count).toBe(1);

    const empty = session.handle({ type: "import", id: 10, name: "notes.txt", text: "hello" }).reply;
    expect(empty).toMatchObject({ type: "import", read: false });
    expect(changes).toHaveLength(1);
  });
});
