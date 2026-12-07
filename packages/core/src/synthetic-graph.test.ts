import { describe, expect, it } from "vitest";
import { displayHolder } from "./display.js";
import { loadGraph } from "./load-graph.js";
import { saveGraph } from "./save-graph.js";
import { FILTER, MERGE, SOURCE, syntheticGraph, syntheticTypes } from "./test/synthetic-graph.js";
import { validate } from "./validate.js";

describe("syntheticGraph (benchmark graphs)", () => {
  it("has exactly the asked number of nodes, with and without subnets", () => {
    for (const count of [8, 41, 100, 333]) {
      expect(syntheticGraph(count).nodeCount).toBe(count);
      expect(syntheticGraph(count, { subnets: false }).nodeCount).toBe(count);
    }
    expect(syntheticGraph(1, { subnets: false }).nodeCount).toBe(1);
  });

  it("is the same for the same arguments", () => {
    expect(syntheticGraph(300)).toEqual(syntheticGraph(300));
  });

  it("is a valid graph: no problems, and it round-trips through save and load", () => {
    const { graph, document } = syntheticGraph(300);
    expect(validate(graph, syntheticTypes)).toEqual([]);
    const loaded = loadGraph(JSON.parse(JSON.stringify(document)), syntheticTypes);
    expect(loaded.ok && saveGraph(loaded.graph)).toEqual(document);
  });

  it("has chains with fan-out, Merges and a subnet holding a nested subnet", () => {
    const { graph, root, bigSubnet } = syntheticGraph(400);
    const typeOf = (path: string) => graph.nodes[path]?.type;
    expect(root.sources.every((path) => typeOf(path) === SOURCE)).toBe(true);
    expect(root.filters.every((path) => typeOf(path) === FILTER)).toBe(true);
    expect(root.merges.every((path) => typeOf(path) === MERGE)).toBe(true);

    const consumers = new Map<string, number>();
    for (const wire of graph.wires) consumers.set(wire.from.node, (consumers.get(wire.from.node) ?? 0) + 1);
    expect([...consumers.values()].some((count) => count > 1)).toBe(true);
    const intoFirstMerge = graph.wires.filter((wire) => wire.to.node === root.merges[0]);
    expect(intoFirstMerge).toHaveLength(4);

    expect(bigSubnet).toBe("/net1");
    const descendants = Object.keys(graph.nodes).filter((path) => path.startsWith("/net1/"));
    expect(descendants.length).toBe(Math.floor(400 / 4));
    expect(graph.nodes["/net1/net2"]).toBeDefined();
  });

  it("gives every network a display node", () => {
    const { graph } = syntheticGraph(400);
    for (const network of ["/", "/net1", "/net1/net2", "/net3"]) {
      expect(displayHolder(graph, network)).toBeDefined();
    }
  });
});
