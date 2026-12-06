import type { Wire } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { insertTypes } from "./test/insert-fixtures.js";
import { planWireStroke, wireStrokeCommands } from "./wire-stroke-plan.js";

const nodes = {
  "/s1": node("source"),
  "/s2": node("source"),
  "/s3": node("source"),
  "/aud": node("audio"),
  "/f1": node("filter"),
  "/f2": node("filter"),
  "/o": node("overlay"),
  "/m": node("merge"),
};

function plan(visited: string[], wires: Wire[] = []) {
  return planWireStroke({ graph: graphOf(nodes, wires), types, visited });
}

describe("planWireStroke", () => {
  it("wires a plain chain in visit order", () => {
    expect(plan(["/s1", "/f1", "/f2"])).toEqual([wire("/s1", "/f1"), wire("/f1", "/f2")]);
  });

  it("puts accumulated sources onto a multi-input in visit order, after the wires it has", () => {
    expect(plan(["/s3", "/s1", "/s2", "/m"])).toEqual([wire("/s3", "/m", 0), wire("/s1", "/m", 1), wire("/s2", "/m", 2)]);
    expect(plan(["/s1", "/s2", "/m"], [wire("/s3", "/m", 0)])).toEqual([wire("/s1", "/m", 1), wire("/s2", "/m", 2)]);
  });

  it("fills two fixed inputs of an overlay with two sources", () => {
    expect(plan(["/s1", "/s2", "/o"])).toEqual([wire("/s1", "/o", 0), wire("/s2", "/o", 1)]);
  });

  it("skips an occupied input for a free one", () => {
    expect(plan(["/s1", "/o"], [wire("/s2", "/o", 0)])).toEqual([wire("/s1", "/o", 1)]);
  });

  it("replaces an occupied input when no input is free (the Tab-menu rule)", () => {
    expect(plan(["/s1", "/f1"], [wire("/s2", "/f1")])).toEqual([wire("/s1", "/f1")]);
  });

  it("leaves extra sources unconnected", () => {
    expect(plan(["/s1", "/s2", "/s3", "/f1"])).toEqual([wire("/s1", "/f1")]);
    // Only the first source may replace a wire the node already has.
    expect(plan(["/s1", "/s2", "/f1"], [wire("/s3", "/f1")])).toEqual([wire("/s1", "/f1")]);
  });

  it("goes into input 0 when no input accepts the type", () => {
    expect(plan(["/aud", "/o"], [wire("/s1", "/o", 1)])).toEqual([wire("/aud", "/o", 0)]);
    expect(plan(["/aud", "/f1"])).toEqual([wire("/aud", "/f1")]);
  });

  it("ignores a revisit", () => {
    expect(plan(["/s1", "/f1", "/s1", "/f2", "/f1"])).toEqual([wire("/s1", "/f1"), wire("/f1", "/f2")]);
  });

  it("uses up accumulated sources: a later node with inputs takes only what came after", () => {
    expect(plan(["/s1", "/f1", "/s2", "/f2"])).toEqual([wire("/s1", "/f1"), wire("/s2", "/f2")]);
    expect(plan(["/f1", "/s1", "/s2", "/m"])).toEqual([wire("/s1", "/m", 0), wire("/s2", "/m", 1)]);
  });

  it("leaves out a wire that would close a loop", () => {
    expect(plan(["/f2", "/f1"], [wire("/f1", "/f2")])).toEqual([]);
  });

  it("leaves from the first output whose type the chosen input accepts", () => {
    const graph = graphOf({ "/s": node("source"), "/split": node("split"), "/f": node("filter") });
    expect(planWireStroke({ graph, types: insertTypes, visited: ["/s", "/split", "/f"] })).toEqual([
      wire("/s", "/split"),
      wire("/split", "/f", 0, 1),
    ]);
  });

  it("a node without outputs feeds nothing; a node of unknown type is skipped", () => {
    const graph = graphOf({ "/s": node("source"), "/sink": node("sink"), "/x": node("nope"), "/f": node("filter") });
    expect(planWireStroke({ graph, types: insertTypes, visited: ["/s", "/sink", "/f"] })).toEqual([wire("/s", "/sink")]);
    expect(planWireStroke({ graph, types: insertTypes, visited: ["/s", "/x", "/f"] })).toEqual([wire("/s", "/f")]);
  });

  it("makes one wire/connect per wire, in order", () => {
    expect(wireStrokeCommands([wire("/s1", "/f1"), wire("/f1", "/f2")])).toEqual([
      { type: "wire/connect", from: { node: "/s1", output: 0 }, to: { node: "/f1", input: 0 } },
      { type: "wire/connect", from: { node: "/f1", output: 0 }, to: { node: "/f2", input: 0 } },
    ]);
  });
});
