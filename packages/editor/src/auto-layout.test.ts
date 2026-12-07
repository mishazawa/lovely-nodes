import { describe, expect, it } from "vitest";
import { LAYOUT_LAYER_HEIGHT, autoLayout, layerNodes, layoutEveryNetwork } from "./auto-layout.js";
import { NODE_WIDTH } from "./geometry.js";
import { graphOf, node, wire } from "./test/fixtures.js";

describe("layerNodes", () => {
  it("puts each node one layer below its deepest upstream node", () => {
    const graph = graphOf(
      { "/src": node("source"), "/f1": node("filter"), "/f2": node("filter"), "/over": node("overlay") },
      [wire("/src", "/f1"), wire("/f1", "/f2"), wire("/src", "/over", 0), wire("/f2", "/over", 1)],
    );
    expect(layerNodes(graph, ["/f1", "/f2", "/over", "/src"])).toEqual([["/src"], ["/f1"], ["/f2"], ["/over"]]);
  });

  it("orders a layer by its upstream columns, then by path", () => {
    const graph = graphOf(
      { "/a": node("source"), "/b": node("source"), "/x": node("filter"), "/y": node("filter") },
      [wire("/b", "/x"), wire("/a", "/y")],
    );
    expect(layerNodes(graph, ["/a", "/b", "/x", "/y"])).toEqual([
      ["/a", "/b"],
      ["/y", "/x"],
    ]);
  });

  it("survives a loop from a hand-written file", () => {
    const graph = graphOf({ "/a": node("filter"), "/b": node("filter") }, [wire("/a", "/b"), wire("/b", "/a")]);
    const layers = layerNodes(graph, ["/a", "/b"]);
    expect(layers.flat().sort()).toEqual(["/a", "/b"]);
  });
});

describe("autoLayout", () => {
  it("places a chain top to bottom, centred on x = 0", () => {
    const graph = graphOf({ "/src": node("source"), "/f": node("filter") }, [wire("/src", "/f")]);
    expect(autoLayout(graph, {}, "/")).toEqual({
      "/src": { x: -NODE_WIDTH / 2, y: 0 },
      "/f": { x: -NODE_WIDTH / 2, y: LAYOUT_LAYER_HEIGHT },
    });
  });

  it("never moves a positioned node and puts new ones right of it", () => {
    const graph = graphOf({ "/a": node("source"), "/b": node("source") });
    const layout = autoLayout(graph, { "/a": { x: 500, y: 300 } }, "/");
    expect(layout["/a"]).toEqual({ x: 500, y: 300 });
    const placed = layout["/b"];
    expect(placed?.y).toBe(300);
    expect(placed?.x).toBeGreaterThanOrEqual(500 + NODE_WIDTH);
  });

  it("only places nodes of the given network", () => {
    const graph = graphOf({ "/net": node("source"), "/net/inner": node("source") });
    expect(Object.keys(autoLayout(graph, {}, "/"))).toEqual(["/net"]);
  });

  it("returns the same layout when every node has a position", () => {
    const graph = graphOf({ "/a": node("source") });
    const layout = { "/a": { x: 0, y: 0 } };
    expect(autoLayout(graph, layout, "/")).toBe(layout);
  });
});

describe("layoutEveryNetwork", () => {
  it("places the missing nodes of every network, not only one", () => {
    const graph = graphOf({ "/src": node("source"), "/net": node("filter"), "/net/a": node("source"), "/net/b/c": node("source") });
    const layout = layoutEveryNetwork(graph, { "/src": { x: 7, y: 7 } });
    expect(Object.keys(layout).sort()).toEqual(["/net", "/net/a", "/net/b/c", "/src"]);
    expect(layout["/src"]).toEqual({ x: 7, y: 7 });
  });

  it("returns the layout itself when every node has a position", () => {
    const graph = graphOf({ "/src": node("source") });
    const layout = { "/src": { x: 0, y: 0 }, "/gone": { x: 1, y: 1 } };
    expect(layoutEveryNetwork(graph, layout)).toBe(layout);
  });
});
