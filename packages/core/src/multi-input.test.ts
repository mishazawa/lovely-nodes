import { describe, expect, it } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
import { effectiveSource } from "./effective-source.js";
import { emptyGraph, type Graph, type Wire } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { inputPortAt } from "./multi-input.js";
import { createRegistry, type NodeTypeRegistry } from "./node-type.js";
import { saveGraph } from "./save-graph.js";
import { validate } from "./validate.js";

const types: NodeTypeRegistry = createRegistry([
  { type: "test::source::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: "test::tone::v1", inputs: [], outputs: [{ type: "audio" }], parms: [] },
  { type: "test::filter::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
  // Merge style: a multi-input only.
  {
    type: "test::merge::v1",
    inputs: [],
    multiInput: { accepts: ["video"], min: 2 },
    outputs: [{ type: "video" }],
    parms: [],
  },
  // Skeleton Blend style: input 0 fixed, then the multi-input from input 1.
  {
    type: "test::blend::v1",
    inputs: [{ accepts: ["video"] }],
    multiInput: { accepts: ["video"] },
    outputs: [{ type: "video" }],
    parms: [],
  },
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

function connect(from: string, to: string, input: number): Command {
  return { type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input } };
}

function wire(from: string, to: string, input: number): Wire {
  return { from: { node: from, output: 0 }, to: { node: to, input } };
}

/** Sources s1..s4; blend1 has s1 in fixed input 0 and s2, s3, s4 in its multi-input (1, 2, 3). */
function blended(): Graph {
  const create = (name: string): Command => ({ type: "node/create", nodeType: "test::source::v1", parent: "/", name });
  return applyAll(emptyGraph(), [
    create("s1"),
    create("s2"),
    create("s3"),
    create("s4"),
    { type: "node/create", nodeType: "test::blend::v1", parent: "/", name: "blend1" },
    connect("/s1", "/blend1", 0),
    connect("/s2", "/blend1", 1),
    connect("/s3", "/blend1", 2),
    connect("/s4", "/blend1", 3),
  ]);
}

function blendWires(graph: Graph): string[] {
  const result: string[] = [];
  for (const w of graph.wires) {
    if (w.to.node === "/blend1") result.push(`${w.to.input}:${w.from.node}`);
  }
  return result;
}

describe("inputPortAt", () => {
  it("numbers the multi-input's wires after the fixed inputs", () => {
    const blend = types["test::blend::v1"];
    if (blend === undefined) throw new Error("missing type");
    expect(inputPortAt(blend, 0)).toBe(blend.inputs[0]);
    expect(inputPortAt(blend, 1)).toBe(blend.multiInput);
    expect(inputPortAt(blend, 7)).toBe(blend.multiInput);
    expect(inputPortAt(blend, -1)).toBeUndefined();
    const filter = types["test::filter::v1"];
    if (filter === undefined) throw new Error("missing type");
    expect(inputPortAt(filter, 1)).toBeUndefined();
  });
});

describe("wire/connect onto a multi-input", () => {
  it("appends at the end, whatever index past the end is given", () => {
    const graph = applyAll(blended(), [{ type: "node/create", nodeType: "test::source::v1", parent: "/", name: "s5" }]);
    const atEnd = mustApply(graph, connect("/s5", "/blend1", 4));
    expect(blendWires(atEnd.graph)).toEqual(["0:/s1", "1:/s2", "2:/s3", "3:/s4", "4:/s5"]);
    const farAway = mustApply(graph, connect("/s5", "/blend1", 99));
    expect(farAway.graph).toEqual(atEnd.graph);
    expect(farAway.events).toEqual([{ type: "wire:connected", from: { node: "/s5", output: 0 }, to: { node: "/blend1", input: 4 } }]);
    expect(farAway.inverse).toEqual([{ type: "wire/disconnect", to: { node: "/blend1", input: 4 } }]);
    expectInverseRestores(graph, connect("/s5", "/blend1", 99));
  });

  it("appends the first wire of an empty multi-input right after the fixed inputs", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/" },
      { type: "node/create", nodeType: "test::merge::v1", parent: "/" },
    ]);
    const result = mustApply(graph, connect("/source1", "/merge1", 5));
    expect(result.graph.wires).toEqual([wire("/source1", "/merge1", 0)]);
    expectInverseRestores(graph, connect("/source1", "/merge1", 5));
  });

  it("replaces the wire at an occupied index", () => {
    const graph = applyAll(blended(), [{ type: "node/create", nodeType: "test::source::v1", parent: "/", name: "s5" }]);
    const result = mustApply(graph, connect("/s5", "/blend1", 2));
    expect(blendWires(result.graph)).toEqual(["0:/s1", "1:/s2", "2:/s5", "3:/s4"]);
    expect(result.events).toEqual([
      { type: "wire:disconnected", from: { node: "/s3", output: 0 }, to: { node: "/blend1", input: 2 } },
      { type: "wire:connected", from: { node: "/s5", output: 0 }, to: { node: "/blend1", input: 2 } },
    ]);
    expectInverseRestores(graph, connect("/s5", "/blend1", 2));
  });

  it("takes the same output more than once", () => {
    const result = mustApply(blended(), connect("/s2", "/blend1", 4));
    expect(blendWires(result.graph)).toEqual(["0:/s1", "1:/s2", "2:/s3", "3:/s4", "4:/s2"]);
  });

  it("rejects a loop into a multi-input", () => {
    const graph = applyAll(blended(), [
      { type: "node/create", nodeType: "test::merge::v1", parent: "/" },
      connect("/blend1", "/merge1", 0),
    ]);
    expect(errorOf(graph, connect("/merge1", "/blend1", 4)).type).toBe("wire-loop");
  });

  it("rejects a negative index", () => {
    expect(errorOf(blended(), connect("/s1", "/blend1", -1))).toEqual({
      type: "port-out-of-range",
      path: "/blend1",
      port: "input",
      index: -1,
    });
  });
});

describe("wire/disconnect from a multi-input", () => {
  it("compacts: later wires shift down by one", () => {
    const result = mustApply(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 2 } });
    expect(blendWires(result.graph)).toEqual(["0:/s1", "1:/s2", "2:/s4"]);
    expect(result.events).toEqual([
      { type: "wire:disconnected", from: { node: "/s3", output: 0 }, to: { node: "/blend1", input: 2 } },
    ]);
  });

  it("is undone by re-inserting at the original position", () => {
    const result = mustApply(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 1 } });
    expect(result.inverse).toEqual([
      connect("/s2", "/blend1", 3),
      { type: "wire/reorder", node: "/blend1", from: 3, to: 1 },
    ]);
    expectInverseRestores(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 1 } });
    expectInverseRestores(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 2 } });
  });

  it("is undone by a plain connect when the last wire was removed", () => {
    const result = mustApply(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 3 } });
    expect(result.inverse).toEqual([connect("/s4", "/blend1", 3)]);
    expectInverseRestores(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 3 } });
  });

  it("leaves a fixed input's gap in place", () => {
    const result = mustApply(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 0 } });
    expect(blendWires(result.graph)).toEqual(["1:/s2", "2:/s3", "3:/s4"]);
    expectInverseRestores(blended(), { type: "wire/disconnect", to: { node: "/blend1", input: 0 } });
  });
});

describe("wire/reorder", () => {
  it("moves a wire to another position, shifting the ones between", () => {
    const result = mustApply(blended(), { type: "wire/reorder", node: "/blend1", from: 3, to: 1 });
    expect(blendWires(result.graph)).toEqual(["0:/s1", "1:/s4", "2:/s2", "3:/s3"]);
    expect(result.events).toEqual([{ type: "wire:reordered", node: "/blend1", from: 3, to: 1 }]);
    expect(result.inverse).toEqual([{ type: "wire/reorder", node: "/blend1", from: 1, to: 3 }]);

    const down = mustApply(blended(), { type: "wire/reorder", node: "/blend1", from: 1, to: 3 });
    expect(blendWires(down.graph)).toEqual(["0:/s1", "1:/s3", "2:/s4", "3:/s2"]);
  });

  it("is undone by its inverse", () => {
    expectInverseRestores(blended(), { type: "wire/reorder", node: "/blend1", from: 3, to: 1 });
    expectInverseRestores(blended(), { type: "wire/reorder", node: "/blend1", from: 1, to: 2 });
  });

  it("changes nothing when a wire stays where it is", () => {
    const result = mustApply(blended(), { type: "wire/reorder", node: "/blend1", from: 2, to: 2 });
    expect(result.graph).toEqual(blended());
    expect(result.events).toEqual([]);
  });

  it("rejects positions outside the multi-input's wires", () => {
    expect(errorOf(blended(), { type: "wire/reorder", node: "/blend1", from: 0, to: 1 })).toEqual({
      type: "port-out-of-range",
      path: "/blend1",
      port: "input",
      index: 0,
    });
    expect(errorOf(blended(), { type: "wire/reorder", node: "/blend1", from: 1, to: 4 })).toEqual({
      type: "no-wire",
      to: { node: "/blend1", input: 4 },
    });
    expect(errorOf(blended(), { type: "wire/reorder", node: "/blend1", from: 1.5, to: 2 }).type).toBe("port-out-of-range");
    expect(errorOf(blended(), { type: "wire/reorder", node: "/nope", from: 1, to: 2 })).toEqual({
      type: "path-not-found",
      path: "/nope",
    });
  });

  it("rejects a node type without a multi-input", () => {
    const graph = applyAll(blended(), [
      { type: "node/create", nodeType: "test::filter::v1", parent: "/" },
      connect("/s1", "/filter1", 0),
    ]);
    expect(errorOf(graph, { type: "wire/reorder", node: "/filter1", from: 0, to: 0 })).toEqual({
      type: "port-out-of-range",
      path: "/filter1",
      port: "input",
      index: 0,
    });
  });
});

describe("node/delete feeding a multi-input", () => {
  it("compacts the multi-input it fed", () => {
    const result = mustApply(blended(), { type: "node/delete", path: "/s3" });
    expect(blendWires(result.graph)).toEqual(["0:/s1", "1:/s2", "2:/s4"]);
    expectInverseRestores(blended(), { type: "node/delete", path: "/s3" });
    expectInverseRestores(blended(), { type: "node/delete", path: "/s2" });
    expectInverseRestores(blended(), { type: "node/delete", path: "/s4" });
  });

  it("emits highest positions first, so applying the events one by one compacts correctly", () => {
    // s2 feeds positions 1 and 3.
    const graph = applyAll(blended(), [connect("/s2", "/blend1", 3)]);
    const result = mustApply(graph, { type: "node/delete", path: "/s2" });
    expect(blendWires(result.graph)).toEqual(["0:/s1", "1:/s3"]);
    expect(result.events.slice(0, 2)).toEqual([
      { type: "wire:disconnected", from: { node: "/s2", output: 0 }, to: { node: "/blend1", input: 3 } },
      { type: "wire:disconnected", from: { node: "/s2", output: 0 }, to: { node: "/blend1", input: 1 } },
    ]);
    expectInverseRestores(graph, { type: "node/delete", path: "/s2" });
  });

  it("is undone for the node that owns the multi-input", () => {
    expectInverseRestores(blended(), { type: "node/delete", path: "/blend1" });
  });
});

describe("node/rename around a multi-input", () => {
  it("keeps every wire's position", () => {
    const result = mustApply(blended(), { type: "node/rename", path: "/s3", name: "middle" });
    expect(blendWires(result.graph)).toEqual(["0:/s1", "1:/s2", "2:/middle", "3:/s4"]);
    const owner = mustApply(blended(), { type: "node/rename", path: "/blend1", name: "mix" });
    expect(owner.graph.wires.filter((w) => w.to.node === "/mix").map((w) => w.to.input)).toEqual([0, 1, 2, 3]);
  });
});

describe("effectiveSource through a bypassed merge", () => {
  it("forwards the multi-input's first wire, which is input 0", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "a" },
      { type: "node/create", nodeType: "test::source::v1", parent: "/", name: "b" },
      { type: "node/create", nodeType: "test::merge::v1", parent: "/", flags: { bypass: true } },
      { type: "node/create", nodeType: "test::filter::v1", parent: "/" },
      connect("/a", "/merge1", 0),
      connect("/b", "/merge1", 1),
      connect("/merge1", "/filter1", 0),
      { type: "wire/reorder", node: "/merge1", from: 1, to: 0 },
    ]);
    expect(effectiveSource(graph, { node: "/filter1", input: 0 })).toEqual({ node: "/b", output: 0 });
  });
});

describe("validate on multi-inputs", () => {
  function merged(sources: readonly string[]): Graph {
    const commands: Command[] = [{ type: "node/create", nodeType: "test::merge::v1", parent: "/" }];
    for (const source of sources) {
      commands.push({ type: "node/create", nodeType: "test::source::v1", parent: "/", name: source });
      commands.push(connect(`/${source}`, "/merge1", 99));
    }
    return applyAll(emptyGraph(), commands);
  }

  it("reports fewer wires than the multi-input's min", () => {
    expect(validate(merged(["a"]), types)).toEqual([{ type: "too-few-inputs", path: "/merge1", min: 2, count: 1 }]);
    expect(validate(merged([]), types)).toEqual([{ type: "too-few-inputs", path: "/merge1", min: 2, count: 0 }]);
    expect(validate(merged(["a", "b"]), types)).toEqual([]);
    expect(validate(merged(["a", "b", "c"]), types)).toEqual([]);
  });

  it("does not count a wire that receives nothing through a bypassed node", () => {
    const graph = applyAll(merged(["a"]), [
      { type: "node/create", nodeType: "test::filter::v1", parent: "/", flags: { bypass: true } },
      connect("/filter1", "/merge1", 99),
    ]);
    expect(validate(graph, types)).toEqual([{ type: "too-few-inputs", path: "/merge1", min: 2, count: 1 }]);
  });

  it("defaults min to 0 and checks port types on every multi wire", () => {
    const graph = applyAll(emptyGraph(), [
      { type: "node/create", nodeType: "test::source::v1", parent: "/" },
      { type: "node/create", nodeType: "test::tone::v1", parent: "/" },
      { type: "node/create", nodeType: "test::blend::v1", parent: "/" },
      connect("/source1", "/blend1", 0),
      connect("/source1", "/blend1", 1),
      connect("/tone1", "/blend1", 2),
    ]);
    expect(validate(graph, types)).toEqual([
      {
        type: "port-type-mismatch",
        path: "/blend1",
        input: 2,
        from: { node: "/tone1", output: 0 },
        portType: "audio",
        accepts: ["video"],
      },
    ]);
  });
});

describe("JSON with multi-inputs", () => {
  it("round-trips a multi-input graph", () => {
    const saved = saveGraph(blended());
    const loaded = loadGraph(JSON.parse(JSON.stringify(saved)), types);
    if (!loaded.ok) throw new Error("expected load to succeed");
    expect(loaded.graph).toEqual(blended());
    expect(saveGraph(loaded.graph)).toEqual(saved);
  });

  it("accepts any number of wires into a multi-input", () => {
    const document = saveGraph(blended());
    const wires = [...document.wires, { from: { node: "/s1", output: 0 }, to: { node: "/blend1", input: 4 } }];
    expect(loadGraph({ ...document, wires }, types).ok).toBe(true);
  });

  it("rejects a gap in the multi-input's range", () => {
    const document = saveGraph(blended());
    const withGap = document.wires.filter((w) => !(w.to.node === "/blend1" && w.to.input === 2));
    expect(loadGraph({ ...document, wires: withGap }, types)).toEqual({
      ok: false,
      errors: [{ type: "multi-input-gap", node: "/blend1", input: 2 }],
    });
    const lateStart = document.wires.filter((w) => !(w.to.node === "/blend1" && w.to.input === 1));
    expect(loadGraph({ ...document, wires: lateStart }, types)).toEqual({
      ok: false,
      errors: [{ type: "multi-input-gap", node: "/blend1", input: 1 }],
    });
  });

  it("allows an empty fixed input before a wired multi-input", () => {
    const document = saveGraph(blended());
    const noFixed = document.wires.filter((w) => !(w.to.node === "/blend1" && w.to.input === 0));
    expect(loadGraph({ ...document, wires: noFixed }, types).ok).toBe(true);
  });
});
