import { DOT_TYPE } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { bypassSelectionCommands, displaySelectionCommands } from "./flag-selection.js";
import { EMPTY_SELECTION } from "./scene.js";
import { selectNode, selectNodes } from "./selection.js";
import { graphOf, node } from "./test/fixtures.js";

const dot = { type: DOT_TYPE, parms: {}, flags: {} };
const graph = graphOf({
  "/source1": node("source", { display: true }),
  "/filter1": node("filter", { bypass: true }),
  "/filter2": node("filter"),
  "/dot1": dot,
});

describe("bypassSelectionCommands", () => {
  it("bypasses every selected node when one of them is not bypassed", () => {
    expect(bypassSelectionCommands(graph, selectNodes(["/filter1", "/filter2", "/source1"]))).toEqual([
      { type: "flag/set", path: "/filter2", flag: "bypass", value: true },
      { type: "flag/set", path: "/source1", flag: "bypass", value: true },
    ]);
  });

  it("clears bypass when every selected node has it", () => {
    expect(bypassSelectionCommands(graph, selectNode("/filter1"))).toEqual([
      { type: "flag/set", path: "/filter1", flag: "bypass", value: false },
    ]);
  });

  it("leaves dots out, and is null with nothing to flag", () => {
    expect(bypassSelectionCommands(graph, selectNodes(["/dot1", "/filter2"]))).toEqual([
      { type: "flag/set", path: "/filter2", flag: "bypass", value: true },
    ]);
    expect(bypassSelectionCommands(graph, selectNode("/dot1"))).toBeNull();
    expect(bypassSelectionCommands(graph, EMPTY_SELECTION)).toBeNull();
  });
});

describe("displaySelectionCommands", () => {
  it("puts display on the current node", () => {
    expect(displaySelectionCommands(graph, selectNodes(["/filter2", "/filter1"], "/filter2"))).toEqual([
      { type: "flag/set", path: "/filter2", flag: "display", value: true },
    ]);
  });

  it("takes the last selected node that is not a dot when a dot is current", () => {
    expect(displaySelectionCommands(graph, selectNodes(["/filter1", "/filter2", "/dot1"]))).toEqual([
      { type: "flag/set", path: "/filter2", flag: "display", value: true },
    ]);
  });

  it("is null when the node already has it, or nothing selected can hold it", () => {
    expect(displaySelectionCommands(graph, selectNode("/source1"))).toBeNull();
    expect(displaySelectionCommands(graph, selectNode("/dot1"))).toBeNull();
    expect(displaySelectionCommands(graph, EMPTY_SELECTION)).toBeNull();
  });
});
