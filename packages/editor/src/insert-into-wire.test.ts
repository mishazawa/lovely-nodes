import { applyTransaction, portsOf, validate, type Graph, type InputRef } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { insertIntoWire } from "./insert-into-wire.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { insertTypes } from "./test/insert-fixtures.js";

function plan(graph: Graph, into: InputRef, path: string) {
  const inserted = graph.nodes[path];
  const ports = inserted === undefined ? undefined : portsOf(inserted, insertTypes);
  if (ports === undefined) throw new Error(`no ports for ${path}`);
  return insertIntoWire({ graph, types: insertTypes, wire: into, path, ports });
}

/** Applies the plan, checks that its inverse gives back `graph`, and returns the graph after. */
function applied(graph: Graph, commands: Parameters<typeof applyTransaction>[1]): Graph {
  const result = applyTransaction(graph, commands, insertTypes);
  if (!result.ok) throw new Error(`refused: ${result.error.type}`);
  const back = applyTransaction(result.graph, result.inverse, insertTypes);
  if (!back.ok) throw new Error(`inverse refused: ${back.error.type}`);
  expect(back.graph).toEqual(graph);
  return result.graph;
}

const chain = graphOf({ "/src": node("source"), "/f": node("filter"), "/n": node("overlay") }, [wire("/src", "/f")]);

describe("insertIntoWire", () => {
  it("goes into the first fixed input accepting the wire's type and replaces the old wire", () => {
    const result = plan(chain, { node: "/f", input: 0 }, "/n");
    expect(result).toEqual({
      commands: [
        { type: "wire/connect", from: { node: "/src", output: 0 }, to: { node: "/n", input: 0 } },
        { type: "wire/connect", from: { node: "/n", output: 0 }, to: { node: "/f", input: 0 } },
      ],
      accepted: true,
    });
    expect(applied(chain, result?.commands ?? []).wires).toEqual(expect.arrayContaining([wire("/src", "/n"), wire("/n", "/f")]));
  });

  it("goes onto the multi-input when no fixed input accepts the type", () => {
    // An audio wire onto a mix's track list; the inserted mix takes it on its own tracks (input 1).
    const graph = graphOf({ "/a": node("audio"), "/out": node("mix"), "/m": node("mix") }, [wire("/a", "/out", 1)]);
    const result = plan(graph, { node: "/out", input: 1 }, "/m");
    expect(result?.commands[0]).toEqual({ type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/m", input: 1 } });
    expect(result?.accepted).toBe(true);
    expect(applied(graph, result?.commands ?? []).wires).toEqual(expect.arrayContaining([wire("/a", "/m", 1), wire("/m", "/out", 1)]));
  });

  it("goes into input 0 when nothing accepts the type, and validate reports the mismatch", () => {
    const graph = graphOf({ "/a": node("audio"), "/m": node("mix"), "/f": node("filter") }, [wire("/a", "/m", 1)]);
    const result = plan(graph, { node: "/m", input: 1 }, "/f");
    expect(result?.accepted).toBe(false);
    expect(result?.commands[0]).toEqual({ type: "wire/connect", from: { node: "/a", output: 0 }, to: { node: "/f", input: 0 } });
    const after = applied(graph, result?.commands ?? []);
    expect(validate(after, insertTypes).filter((problem) => problem.path === "/f").map((problem) => problem.type)).toEqual([
      "port-type-mismatch",
    ]);
  });

  it("leaves from the first output the consumer's input accepts", () => {
    const graph = graphOf({ "/src": node("source"), "/f": node("filter"), "/s": node("split") }, [wire("/src", "/f")]);
    const result = plan(graph, { node: "/f", input: 0 }, "/s");
    expect(result?.commands[1]).toEqual({ type: "wire/connect", from: { node: "/s", output: 1 }, to: { node: "/f", input: 0 } });
    applied(graph, result?.commands ?? []);
  });

  it("keeps a consumer's multi-input order", () => {
    const graph = graphOf(
      { "/a": node("source"), "/b": node("source"), "/c": node("source"), "/m": node("merge"), "/f": node("filter") },
      [wire("/a", "/m", 0), wire("/b", "/m", 1), wire("/c", "/m", 2)],
    );
    const result = plan(graph, { node: "/m", input: 1 }, "/f");
    const after = applied(graph, result?.commands ?? []);
    const into = after.wires.filter((w) => w.to.node === "/m").sort((x, y) => x.to.input - y.to.input);
    expect(into.map((w) => w.from.node)).toEqual(["/a", "/f", "/c"]);
    expect(after.wires).toContainEqual(wire("/b", "/f"));
  });

  it("is null without a wire at that input, or for a node lacking an input or an output", () => {
    expect(plan(chain, { node: "/n", input: 0 }, "/n")).toBeNull();
    const graph = graphOf({ ...chain.nodes, "/s2": node("source"), "/k": node("sink") }, [...chain.wires]);
    expect(plan(graph, { node: "/f", input: 0 }, "/s2")).toBeNull();
    expect(plan(graph, { node: "/f", input: 0 }, "/k")).toBeNull();
  });
});
