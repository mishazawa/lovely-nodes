import { validate, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeClassName, nodeContentKey, nodeTransform, wireClassName, wireKey } from "./draw-keys.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, scene, type Scene, type SceneNode, type Selection } from "./scene.js";
import { selectNode } from "./selection.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

const chain = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }) }, [wire("/src", "/f")]);
const chainLayout: Layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 } };

function sceneOf(graph: Graph, layout: Layout, selection: Selection = EMPTY_SELECTION): Scene {
  return scene({ graph, types, layout, view: initialView(), selection, problems: validate(graph, types) });
}

function nodeAt(result: Scene, path: string): SceneNode {
  const found = result.nodes.find((each) => each.path === path);
  if (found === undefined) throw new Error(`no node ${path}`);
  return found;
}

describe("nodeContentKey", () => {
  it("stays the same when a node only moves, while its transform follows", () => {
    const before = nodeAt(sceneOf(chain, chainLayout), "/f");
    const after = nodeAt(sceneOf(chain, { ...chainLayout, "/f": { x: 37.5, y: 220 } }), "/f");
    expect(nodeContentKey(after)).toBe(nodeContentKey(before));
    expect(nodeTransform(before)).toBe("translate(0 100)");
    expect(nodeTransform(after)).toBe("translate(37.5 220)");
  });

  it("stays the same when a node is selected: that is a class on its group", () => {
    const plain = nodeAt(sceneOf(chain, chainLayout), "/f");
    const selected = nodeAt(sceneOf(chain, chainLayout, selectNode("/f")), "/f");
    expect(nodeContentKey(selected)).toBe(nodeContentKey(plain));
    expect(nodeClassName(plain, false)).toBe("ln-node");
    expect(nodeClassName(selected, false)).toBe("ln-node ln-selected ln-current");
  });

  it("changes with what is drawn inside the group: flags, name and problems", () => {
    const base = nodeContentKey(nodeAt(sceneOf(chain, chainLayout), "/f"));
    const bypassed = graphOf({ "/src": node("source"), "/f": node("filter", { display: true, bypass: true }) }, [wire("/src", "/f")]);
    const renamed = graphOf({ "/src": node("source"), "/g": node("filter", { display: true }) }, [wire("/src", "/g")]);
    const unwired = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }) });
    expect(nodeContentKey(nodeAt(sceneOf(bypassed, chainLayout), "/f"))).not.toBe(base);
    expect(nodeContentKey(nodeAt(sceneOf(renamed, { ...chainLayout, "/g": { x: 0, y: 100 } }), "/g"))).not.toBe(base);
    expect(nodeContentKey(nodeAt(sceneOf(unwired, chainLayout), "/f"))).not.toBe(base);
  });

  it("marks a node visited by the wire stroke in its class", () => {
    expect(nodeClassName(nodeAt(sceneOf(chain, chainLayout), "/src"), true)).toBe("ln-node ln-visited");
  });
});

describe("wires", () => {
  it("are keyed by their input end", () => {
    expect(wireKey({ node: "/f", input: 0 })).not.toBe(wireKey({ node: "/f", input: 1 }));
    expect(wireKey({ node: "/f", input: 1 })).toBe(wireKey({ node: "/f", input: 1 }));
  });

  it("carry their state in the class", () => {
    const [plain] = sceneOf(chain, chainLayout).wires;
    if (plain === undefined) throw new Error("no wire");
    expect(wireClassName(plain)).toBe("ln-wire");
    expect(wireClassName({ ...plain, selected: true, insert: "mismatch", cut: true })).toBe(
      "ln-wire ln-selected ln-insert ln-insert-mismatch ln-cut",
    );
  });
});
