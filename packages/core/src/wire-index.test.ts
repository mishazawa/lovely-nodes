import { describe, expect, it } from "vitest";
import type { Wire } from "./graph.js";
import type { Path } from "./path.js";
import { syntheticGraph } from "./test/synthetic-graph.js";
import { wireIndex } from "./wire-index.js";
import { reaches, wireInto, wiresFrom, wiresInto } from "./wires.js";

const a0: Wire = { from: { node: "/src1", output: 0 }, to: { node: "/a1", input: 0 } };
const a1: Wire = { from: { node: "/src1", output: 1 }, to: { node: "/a1", input: 1 } };
const b0: Wire = { from: { node: "/a1", output: 0 }, to: { node: "/b1", input: 0 } };

describe("wire index", () => {
  it("finds wires by their to node and input, and by their from node, in list order", () => {
    const index = wireIndex([a0, a1, b0]);
    expect(index.into.get("/a1")?.get(1)).toBe(a1);
    expect([...(index.into.get("/a1")?.values() ?? [])]).toEqual([a0, a1]);
    expect(index.from.get("/src1")).toEqual([a0, a1]);
    expect(index.from.get("/b1")).toBeUndefined();
  });

  it("is built once per wire list and anew for a new list", () => {
    const wires = [a0, b0];
    expect(wireIndex(wires)).toBe(wireIndex(wires));
    const next = [...wires, a1];
    expect(wireIndex(next)).not.toBe(wireIndex(wires));
    expect(wireIndex(next).into.get("/a1")?.get(1)).toBe(a1);
  });
});

describe("wire lookups on a large graph", () => {
  const { graph } = syntheticGraph(500);
  const wires = graph.wires;
  const paths = Object.keys(graph.nodes);

  it("give the same wires as a scan of the whole list, in list order", () => {
    for (const path of paths) {
      expect(wiresInto(wires, path)).toEqual(wires.filter((wire) => wire.to.node === path));
      expect(wiresFrom(wires, path)).toEqual(wires.filter((wire) => wire.from.node === path));
    }
    for (const wire of wires) {
      expect(wireInto(wires, wire.to)).toBe(wire);
    }
    expect(wireInto(wires, { node: paths[0] as string, input: 99 })).toBeUndefined();
  });

  it("reach the same nodes as following the wires by scanning the list", () => {
    // Every 25th node keeps this quick; the sample covers sources, filters, merges and subnets.
    const sample = paths.filter((_, index) => index % 25 === 0);
    for (const from of sample) {
      const downstream = downstreamByScan(wires, from);
      for (const to of paths) {
        expect(reaches(wires, from, to)).toBe(downstream.has(to));
      }
    }
  });
});

/** `from` and every node downstream of it, found with no index. */
function downstreamByScan(wires: readonly Wire[], from: Path): Set<Path> {
  const seen = new Set<Path>([from]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const wire of wires) {
      if (seen.has(wire.from.node) && !seen.has(wire.to.node)) {
        seen.add(wire.to.node);
        grew = true;
      }
    }
  }
  return seen;
}
