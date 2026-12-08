import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import { applyTransaction } from "./apply-transaction.js";
import { collapseIntoSubnetCommands } from "./collapse-into-subnet.js";
import type { Command } from "./command.js";
import { extractSubnetCommands } from "./extract-subnet.js";
import { emptyGraph, isExpression, type Graph, type ParmValue } from "./graph.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { referenceIndex } from "./reference-index.js";
import { saveGraph } from "./save-graph.js";
import { SUBNET_TYPE, coreNodeTypes } from "./subnet.js";

const P = "test::p::v1";

const types: NodeTypeRegistry = createRegistry([
  ...coreNodeTypes,
  {
    type: P,
    inputs: [],
    outputs: [{ type: "video" }],
    parms: [
      { name: "id", type: "int", default: 0 },
      { name: "a", type: "float", default: 0 },
      { name: "b", type: "float", default: 0 },
      { name: "e", type: "string", default: "" },
      { name: "f", type: "string", default: "" },
    ],
  },
]);

function mustApply(graph: Graph, command: Command) {
  const result = applyCommand(graph, command, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result;
}

function mustTransact(graph: Graph, commands: readonly Command[]) {
  const result = applyTransaction(graph, commands, types);
  if (!result.ok) throw new Error(`unexpected ${result.error.type}`);
  return result;
}

function node(parent: string, name: string, id: number, parms: Record<string, ParmValue> = {}): Command {
  return { type: "node/create", nodeType: P, parent, name, parms: { id, ...parms } };
}

function subnet(parent: string, name: string): Command {
  return { type: "node/create", nodeType: SUBNET_TYPE, parent, name };
}

/**
 * Root: net (subnet), dest (subnet), z, u.
 * /net: x (the target), y (refers to its sibling x), w (refers out to /z), v (refers to
 * x through the subnet's own name). /z refers into /net in every style; /u refers to /z.
 */
function fixture(): Graph {
  return mustTransact(emptyGraph(), [
    subnet("/", "net"),
    subnet("/", "dest"),
    node("/net", "x", 1),
    node("/net", "y", 2, { e: { expr: "(ch ../x/a)" } }),
    node("/net", "w", 3, { e: { expr: "(+ (ch ../../z/a) (ch /z/b) (ch ../../net/../z/a))" } }),
    node("/net", "v", 4, { e: { expr: "(ch ../../net/x/a)" } }),
    node("/", "z", 5, {
      e: { expr: "(+ (ch ../net/x/a) (ch /net/x/b) (ch ../net/../net/x/a))" },
      f: { expr: "(ch  /net/x/a ) \\(ch /net/x/a)" },
    }),
    node("/", "u", 6, { e: { expr: "(ch ../z/a)" } }),
  ]).graph;
}

function exprOf(graph: Graph, path: string, parm: string): string | undefined {
  const value = graph.nodes[path]?.parms[parm];
  return value !== undefined && isExpression(value) ? value.expr : undefined;
}

function savedText(graph: Graph): string {
  return JSON.stringify(saveGraph(graph));
}

function expectInverseRestoresBytes(graph: Graph, command: Command) {
  const result = mustApply(graph, command);
  const undone = mustTransact(result.graph, result.inverse);
  expect(savedText(undone.graph)).toBe(savedText(graph));
}

/** Every reference as `holder id.parm → target id.parm`; null ids for targets that do not exist. */
function referencesById(graph: Graph): string[] {
  const lines: string[] = [];
  for (const [holder, byParm] of referenceIndex(graph.nodes).held) {
    const holderId = graph.nodes[holder]?.parms["id"];
    for (const [parm, held] of byParm) {
      for (const { target } of held) {
        const targetId = target === null ? null : graph.nodes[target.node]?.parms["id"];
        lines.push(`${String(holderId)}.${parm} → ${String(targetId)}.${target?.parm ?? "?"}`);
      }
    }
  }
  return lines.sort();
}

describe("node/rename rewrites references", () => {
  const rename: Command = { type: "node/rename", path: "/net", name: "box" };

  it("rewrites references into the renamed subtree, keeping their style", () => {
    const { graph } = mustApply(fixture(), rename);
    expect(exprOf(graph, "/z", "e")).toBe("(+ (ch ../box/x/a) (ch /box/x/b) (ch ../box/x/a))");
    expect(exprOf(graph, "/z", "f")).toBe("(ch  /box/x/a ) \\(ch /net/x/a)");
  });

  it("rewrites a moved holder's references only where they no longer name the target", () => {
    const { graph } = mustApply(fixture(), rename);
    expect(exprOf(graph, "/box/y", "e")).toBe("(ch ../x/a)");
    expect(exprOf(graph, "/box/w", "e")).toBe("(+ (ch ../../z/a) (ch /z/b) (ch ../../net/../z/a))");
    expect(exprOf(graph, "/box/v", "e")).toBe("(ch ../x/a)");
    expect(exprOf(graph, "/u", "e")).toBe("(ch ../z/a)");
  });

  it("keeps every reference on the same nodes", () => {
    const graph = fixture();
    expect(referencesById(mustApply(graph, rename).graph)).toEqual(referencesById(graph));
  });

  it("emits node:renamed, then one parm:changed per rewritten parm, with new paths", () => {
    const graph = fixture();
    const { events } = mustApply(graph, rename);
    expect(events[0]?.type).toBe("node:renamed");
    expect(events.slice(1)).toEqual([
      {
        type: "parm:changed",
        path: "/box/v",
        parm: "e",
        value: { expr: "(ch ../x/a)" },
        previous: { expr: "(ch ../../net/x/a)" },
      },
      {
        type: "parm:changed",
        path: "/z",
        parm: "e",
        value: { expr: "(+ (ch ../box/x/a) (ch /box/x/b) (ch ../box/x/a))" },
        previous: { expr: "(+ (ch ../net/x/a) (ch /net/x/b) (ch ../net/../net/x/a))" },
      },
      {
        type: "parm:changed",
        path: "/z",
        parm: "f",
        value: { expr: "(ch  /box/x/a ) \\(ch /net/x/a)" },
        previous: { expr: "(ch  /net/x/a ) \\(ch /net/x/a)" },
      },
    ]);
  });

  it("has as inverse the rename back, then parm/set with the old text of each rewritten parm", () => {
    const { inverse } = mustApply(fixture(), rename);
    expect(inverse).toEqual([
      { type: "node/rename", path: "/box", name: "net" },
      { type: "parm/set", path: "/net/v", parm: "e", value: { expr: "(ch ../../net/x/a)" } },
      { type: "parm/set", path: "/z", parm: "e", value: { expr: "(+ (ch ../net/x/a) (ch /net/x/b) (ch ../net/../net/x/a))" } },
      { type: "parm/set", path: "/z", parm: "f", value: { expr: "(ch  /net/x/a ) \\(ch /net/x/a)" } },
    ]);
  });

  it("is undone byte for byte: target moving, holder moving, both", () => {
    const graph = fixture();
    expectInverseRestoresBytes(graph, rename);
    expectInverseRestoresBytes(graph, { type: "node/rename", path: "/net/x", name: "x2" });
    expectInverseRestoresBytes(graph, { type: "node/rename", path: "/z", name: "zz" });
  });

  it("rewrites references to a renamed leaf node from its siblings and from outside", () => {
    const { graph, events } = mustApply(fixture(), { type: "node/rename", path: "/net/x", name: "x2" });
    expect(exprOf(graph, "/net/y", "e")).toBe("(ch ../x2/a)");
    expect(exprOf(graph, "/net/v", "e")).toBe("(ch ../x2/a)");
    expect(exprOf(graph, "/z", "e")).toBe("(+ (ch ../net/x2/a) (ch /net/x2/b) (ch ../net/x2/a))");
    expect(events.filter((event) => event.type === "parm:changed")).toHaveLength(4);
  });

  it("rewrites nothing and emits no parm:changed when nothing refers across the move", () => {
    const { events, inverse } = mustApply(fixture(), { type: "node/rename", path: "/u", name: "u2" });
    expect(events.map((event) => event.type)).toEqual(["node:renamed"]);
    expect(inverse).toHaveLength(1);
  });
});

describe("node/reparent rewrites references", () => {
  const reparent: Command = { type: "node/reparent", path: "/net", parent: "/dest" };

  it("rewrites references into the moved subtree and those its holders make out of it", () => {
    const { graph } = mustApply(fixture(), reparent);
    expect(exprOf(graph, "/z", "e")).toBe("(+ (ch ../dest/net/x/a) (ch /dest/net/x/b) (ch ../dest/net/x/a))");
    expect(exprOf(graph, "/dest/net/w", "e")).toBe("(+ (ch ../../../z/a) (ch /z/b) (ch ../../../z/a))");
    expect(exprOf(graph, "/dest/net/y", "e")).toBe("(ch ../x/a)");
    expect(exprOf(graph, "/dest/net/v", "e")).toBe("(ch ../../net/x/a)");
  });

  it("keeps every reference on the same nodes", () => {
    const graph = fixture();
    expect(referencesById(mustApply(graph, reparent).graph)).toEqual(referencesById(graph));
  });

  it("keeps the moved node's rewritten references when it takes display on arrival", () => {
    const { graph, events } = mustApply(fixture(), { type: "node/reparent", path: "/z", parent: "/dest" });
    expect(graph.nodes["/dest/z"]?.flags.display).toBe(true);
    expect(exprOf(graph, "/dest/z", "e")).toBe("(+ (ch ../../net/x/a) (ch /net/x/b) (ch ../../net/x/a))");
    expect(events.map((event) => event.type)).toEqual(["node:renamed", "parm:changed", "parm:changed", "parm:changed", "flag:changed"]);
  });

  it("emits node:renamed first, then one parm:changed per rewritten parm", () => {
    const { events } = mustApply(fixture(), reparent);
    expect(events[0]?.type).toBe("node:renamed");
    const changed = events.filter((event) => event.type === "parm:changed");
    expect(changed.map((event) => `${event.path}.${event.parm}`)).toEqual(["/dest/net/w.e", "/z.e", "/z.f"]);
    expect(events.slice(1, 1 + changed.length)).toEqual(changed);
  });

  it("is undone byte for byte: target moving, holder moving, both", () => {
    const graph = fixture();
    expectInverseRestoresBytes(graph, reparent);
    expectInverseRestoresBytes(graph, { type: "node/reparent", path: "/z", parent: "/dest" });
    expectInverseRestoresBytes(graph, { type: "node/reparent", path: "/net/x", parent: "/dest", name: "moved" });
  });

  it("ends its inverse with a parm/set of the old text for each rewritten parm", () => {
    const { inverse } = mustApply(fixture(), reparent);
    expect(inverse[0]).toEqual({ type: "node/reparent", path: "/dest/net", parent: "/", name: "net" });
    const sets = inverse.filter((command) => command.type === "parm/set");
    expect(sets.map((command) => `${command.path}.${command.parm}`)).toEqual(["/net/w.e", "/z.e", "/z.f"]);
  });
});

describe("collapse and extract keep references working", () => {
  it("collapse into a subnet keeps every reference on the same nodes, and its inverse restores the bytes", () => {
    const graph = fixture();
    const plan = collapseIntoSubnetCommands(graph, types, ["/z", "/u"]);
    if (!plan.ok) throw new Error(`unexpected ${plan.error.type}`);
    const result = mustTransact(graph, plan.commands);
    expect(referencesById(result.graph)).toEqual(referencesById(graph));
    expect(savedText(mustTransact(result.graph, result.inverse).graph)).toBe(savedText(graph));
  });

  it("extract keeps every reference on the same nodes", () => {
    const graph = fixture();
    const plan = extractSubnetCommands(graph, types, "/net");
    if (!plan.ok) throw new Error(`unexpected ${plan.error.type}`);
    const result = mustTransact(graph, plan.commands);
    expect(referencesById(result.graph)).toEqual(referencesById(graph));
    expect(savedText(mustTransact(result.graph, result.inverse).graph)).toBe(savedText(graph));
  });
});

describe("node/delete rewrites nothing", () => {
  it("leaves the reference dangling, and undoing the delete makes it resolve again", () => {
    const graph = fixture();
    const deleted = mustApply(graph, { type: "node/delete", path: "/net/x" });
    expect(deleted.events.some((event) => event.type === "parm:changed")).toBe(false);
    expect(exprOf(deleted.graph, "/z", "e")).toBe(exprOf(graph, "/z", "e"));
    expect(referencesById(deleted.graph)).toContain("5.e → undefined.a");

    const undone = mustTransact(deleted.graph, deleted.inverse);
    expect(referencesById(undone.graph)).toEqual(referencesById(graph));
    expect(savedText(undone.graph)).toBe(savedText(graph));
  });
});

describe("holders of unknown type", () => {
  /** /net/x as in the fixture, plus /odd (a type no registry knows) referring into /net. */
  function withUnknownHolder(): Graph {
    const graph = fixture();
    const odd = { type: "test::nope::v1", parms: { k: { expr: "(ch ../net/x/a)" }, plain: 1 }, flags: {} };
    return { nodes: { ...graph.nodes, "/odd": odd }, wires: graph.wires };
  }

  it("rewrites their references on rename and reparent, and undo restores the bytes", () => {
    const graph = withUnknownHolder();
    const renamed = mustApply(graph, { type: "node/rename", path: "/net", name: "box" });
    expect(exprOf(renamed.graph, "/odd", "k")).toBe("(ch ../box/x/a)");
    expectInverseRestoresBytes(graph, { type: "node/rename", path: "/net", name: "box" });
    expectInverseRestoresBytes(graph, { type: "node/reparent", path: "/net/x", parent: "/dest" });
  });
});
