import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command, NodeCreate, NodeReparent } from "./command.js";
import { displayHolder } from "./display.js";
import { emptyGraph, type Graph } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { SUBNET_TYPE, coreNodeTypes } from "./subnet.js";

const types: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  { type: "test::video::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: "test::vfilter::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
]);

function mustApply(graph: Graph, command: Command) {
  const result = applyCommand(graph, command, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result;
}

function applyAll(graph: Graph, commands: readonly Command[]): Graph {
  let current = graph;
  for (const command of commands) current = mustApply(current, command).graph;
  return current;
}

function expectInverseRestores(graph: Graph, command: Command) {
  const result = mustApply(graph, command);
  expect(applyAll(result.graph, result.inverse)).toEqual(graph);
}

function errorOf(graph: Graph, command: Command) {
  const result = applyCommand(graph, command, types);
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

function create(nodeType: string, parent: string, name: string): NodeCreate {
  return { type: "node/create", nodeType, parent, name };
}

function connect(from: string, to: string): Command {
  return { type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input: 0 } };
}

function reparent(path: string, parent: string, name?: string): NodeReparent {
  return { type: "node/reparent", path, parent, ...(name === undefined ? {} : { name }) };
}

/**
 * Root: src (display), net (subnet), dest (subnet), lone.
 * /net: v → f (f holds display), and a nested subnet /net/deep holding /net/deep/x.
 * /dest: keep (display), and a node named net.
 */
function fixture(): Graph {
  return applyAll(emptyGraph(), [
    create("test::video::v1", "/", "src"),
    create(SUBNET_TYPE, "/", "net"),
    create(SUBNET_TYPE, "/", "dest"),
    create("test::vfilter::v1", "/", "lone"),
    create("test::video::v1", "/net", "v"),
    create("test::vfilter::v1", "/net", "f"),
    connect("/net/v", "/net/f"),
    { type: "flag/set", path: "/net/f", flag: "display", value: true },
    create(SUBNET_TYPE, "/net", "deep"),
    create("test::video::v1", "/net/deep", "x"),
    create("test::video::v1", "/dest", "keep"),
  ]);
}

/** The fixture with /net/f, the display node of /net, unwired so it can move. */
function unwiredF(): Graph {
  return applyAll(fixture(), [{ type: "wire/disconnect", to: { node: "/net/f", input: 0 } }]);
}

describe("node/reparent", () => {
  it("moves a subnet with its subtree and inner wires, re-keying every path", () => {
    const graph = fixture();
    const result = mustApply(graph, reparent("/net", "/dest"));
    expect(Object.keys(result.graph.nodes).sort()).toEqual([
      "/dest",
      "/dest/keep",
      "/dest/net",
      "/dest/net/deep",
      "/dest/net/deep/x",
      "/dest/net/f",
      "/dest/net/v",
      "/lone",
      "/src",
    ]);
    expect(result.graph.wires).toEqual([
      { from: { node: "/dest/net/v", output: 0 }, to: { node: "/dest/net/f", input: 0 } },
    ]);
    expect(result.graph.nodes["/dest/net/f"]?.flags).toEqual({ display: true });
    expect(result.events).toEqual([
      {
        type: "node:renamed",
        renames: [
          { from: "/net", to: "/dest/net" },
          { from: "/net/deep", to: "/dest/net/deep" },
          { from: "/net/deep/x", to: "/dest/net/deep/x" },
          { from: "/net/f", to: "/dest/net/f" },
          { from: "/net/v", to: "/dest/net/v" },
        ],
      },
    ]);
    expect(result.inverse).toEqual([{ type: "node/reparent", path: "/dest/net", parent: "/", name: "net" }]);
    expectInverseRestores(graph, reparent("/net", "/dest"));
  });

  it("moves a node out to the root", () => {
    const graph = fixture();
    const result = mustApply(graph, reparent("/net/deep", "/"));
    expect(result.graph.nodes["/deep/x"]).toBeDefined();
    expect(result.graph.nodes["/net/deep"]).toBeUndefined();
    expectInverseRestores(graph, reparent("/net/deep", "/"));
  });

  it("suffixes a name taken in the new network, and the inverse restores the old name", () => {
    const graph = applyAll(fixture(), [create("test::video::v1", "/net", "lone")]);
    const result = mustApply(graph, reparent("/lone", "/net"));
    expect(result.events).toEqual([{ type: "node:renamed", renames: [{ from: "/lone", to: "/net/lone1" }] }]);
    expect(result.inverse).toEqual([{ type: "node/reparent", path: "/net/lone1", parent: "/", name: "lone" }]);
    expectInverseRestores(graph, reparent("/lone", "/net"));
  });

  it("takes an explicit name, suffixed when taken", () => {
    const graph = fixture();
    expect(mustApply(graph, reparent("/lone", "/net", "moved")).graph.nodes["/net/moved"]).toBeDefined();
    expect(mustApply(graph, reparent("/lone", "/net", "f")).graph.nodes["/net/f1"]).toBeDefined();
    expectInverseRestores(graph, reparent("/lone", "/net", "f"));
  });

  it("acts as a rename within the same network, and as nothing without a new name", () => {
    const graph = fixture();
    const same = mustApply(graph, reparent("/lone", "/"));
    expect(same.graph).toBe(graph);
    expect(same.events).toEqual([]);
    const renamed = mustApply(graph, reparent("/lone", "/", "solo"));
    expect(renamed.events).toEqual([{ type: "node:renamed", renames: [{ from: "/lone", to: "/solo" }] }]);
    expectInverseRestores(graph, reparent("/lone", "/", "solo"));
  });

  it("refuses while the node has wires to nodes outside the moved subtree", () => {
    const graph = applyAll(fixture(), [connect("/src", "/lone")]);
    expect(errorOf(graph, reparent("/lone", "/net"))).toEqual({
      type: "reparent-with-outside-wires",
      path: "/lone",
      wires: [{ from: { node: "/src", output: 0 }, to: { node: "/lone", input: 0 } }],
    });
    expect(errorOf(graph, reparent("/src", "/net")).type).toBe("reparent-with-outside-wires");
    // A wire inside the moved subtree is no obstacle.
    expect(mustApply(graph, reparent("/net", "/dest")).ok).toBe(true);
  });

  it("refuses a parent that is the node itself or inside its subtree", () => {
    const graph = fixture();
    expect(errorOf(graph, reparent("/net", "/net"))).toEqual({ type: "reparent-into-own-subtree", path: "/net", parent: "/net" });
    expect(errorOf(graph, reparent("/net", "/net/deep"))).toEqual({
      type: "reparent-into-own-subtree",
      path: "/net",
      parent: "/net/deep",
    });
  });

  it("refuses a missing node, a missing parent, a parent that is not a network and a malformed name", () => {
    const graph = fixture();
    expect(errorOf(graph, reparent("/nope", "/net"))).toEqual({ type: "path-not-found", path: "/nope" });
    expect(errorOf(graph, reparent("/lone", "/nope"))).toEqual({ type: "path-not-found", path: "/nope" });
    expect(errorOf(graph, reparent("/lone", "/src"))).toEqual({ type: "parent-not-network", path: "/src" });
    expect(errorOf(graph, reparent("/lone", "/net", "1bad"))).toEqual({ type: "malformed-name", name: "1bad" });
  });

  describe("display", () => {
    it("is cleared on a display node moved into a network that has one; display moves on in the source", () => {
      const graph = unwiredF();
      const result = mustApply(graph, reparent("/net/f", "/dest"));
      expect(result.graph.nodes["/dest/f"]?.flags).toEqual({});
      expect(displayHolder(result.graph, "/dest")).toBe("/dest/keep");
      expect(displayHolder(result.graph, "/net")).toBe("/net/deep");
      expect(result.events.slice(1)).toEqual([
        { type: "flag:changed", path: "/dest/f", flag: "display", value: false },
        { type: "flag:changed", path: "/net/deep", flag: "display", value: true },
      ]);
      expectInverseRestores(graph, reparent("/net/f", "/dest"));
    });

    it("moves display in the source to the first sibling left, and the inverse takes it back", () => {
      const graph = fixture();
      const result = mustApply(graph, reparent("/src", "/dest"));
      expect(displayHolder(result.graph, "/")).toBe("/dest");
      expect(displayHolder(result.graph, "/dest")).toBe("/dest/keep");
      expect(result.inverse).toEqual([
        { type: "node/reparent", path: "/dest/src", parent: "/", name: "src" },
        { type: "flag/set", path: "/src", flag: "display", value: true },
      ]);
      expectInverseRestores(graph, reparent("/src", "/dest"));
    });

    it("is given to a node moved into an empty network", () => {
      const graph = applyAll(fixture(), [create(SUBNET_TYPE, "/", "empty")]);
      const result = mustApply(graph, reparent("/lone", "/empty"));
      expect(result.graph.nodes["/empty/lone"]?.flags).toEqual({ display: true });
      expect(result.events.slice(1)).toEqual([{ type: "flag:changed", path: "/empty/lone", flag: "display", value: true }]);
      expectInverseRestores(graph, reparent("/lone", "/empty"));
    });

    it("stays on a display node moved into an empty network, leaving its old network empty", () => {
      const graph = applyAll(fixture(), [create(SUBNET_TYPE, "/", "empty")]);
      const result = mustApply(graph, reparent("/dest/keep", "/empty"));
      expect(result.graph.nodes["/empty/keep"]?.flags).toEqual({ display: true });
      expect(result.events).toHaveLength(1);
      expectInverseRestores(graph, reparent("/dest/keep", "/empty"));
    });

    it("leaves the source network with exactly one display node", () => {
      const graph = unwiredF();
      const result = mustApply(graph, reparent("/net/f", "/"));
      const holders = Object.keys(result.graph.nodes).filter(
        (path) => path.startsWith("/net/") && path.split("/").length === 3 && result.graph.nodes[path]?.flags.display === true,
      );
      expect(holders).toEqual(["/net/deep"]);
      expectInverseRestores(graph, reparent("/net/f", "/"));
    });
  });
});
