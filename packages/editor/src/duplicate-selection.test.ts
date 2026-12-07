import { describe, expect, it } from "vitest";
import { DUPLICATE_OFFSET, duplicateSelection } from "./duplicate-selection.js";
import type { Layout } from "./layout.js";
import { selectNodes } from "./selection.js";
import { editorHarness } from "./test/editor-harness.js";
import { graphOf, node, subnetTypes as types, wire } from "./test/fixtures.js";

const graph = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }) }, [wire("/src", "/f")]);
const layout: Layout = { "/src": { x: 0, y: 0 }, "/f": { x: 40, y: 100 } };

describe("duplicateSelection", () => {
  it("copies the selection with its inner wires beside the originals and selects the copy", () => {
    const result = duplicateSelection({ graph, types, network: "/", layout, paths: ["/src", "/f"] });
    if (result === null) throw new Error("nothing duplicated");
    expect(result.paths).toEqual(["/f1", "/src1"]);
    expect(result.selection).toEqual(selectNodes(["/f1", "/src1"]));
    expect(result.layout["/src1"]).toEqual({ x: DUPLICATE_OFFSET.x, y: DUPLICATE_OFFSET.y });
    expect(result.layout["/f1"]).toEqual({ x: 40 + DUPLICATE_OFFSET.x, y: 100 + DUPLICATE_OFFSET.y });
    expect(result.transaction).toContainEqual({ type: "wire/connect", from: { node: "/src1", output: 0 }, to: { node: "/f1", input: 0 } });
  });

  it("is one history entry that undo takes back", () => {
    const harness = editorHarness(graph, types, layout);
    const result = duplicateSelection({ graph, types, network: "/", layout, paths: ["/f"] });
    if (result === null) throw new Error("nothing duplicated");
    expect(harness.editorStore.dispatch({ type: "selection/set", nodes: ["/f"] }).ok).toBe(true);
    const outcome = harness.editorStore.dispatch({ type: "selection/duplicate" });
    expect(outcome.ok).toBe(true);
    expect(harness.layout()["/f1"]).toEqual(result.layout["/f1"]);
    expect(Object.keys(harness.store.getGraph().nodes).sort()).toEqual(["/f", "/f1", "/src"]);
    // The copy never takes display from the original.
    expect(harness.store.getGraph().nodes["/f1"]?.flags.display).not.toBe(true);
    expect(harness.editorStore.undo()).toBe(true);
    expect(harness.store.getGraph()).toEqual(graph);
  });

  it("is null when nothing selected is in the network", () => {
    expect(duplicateSelection({ graph, types, network: "/", layout, paths: [] })).toBeNull();
  });
});
