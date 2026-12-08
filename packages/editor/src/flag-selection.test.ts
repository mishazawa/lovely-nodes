import { DOT_TYPE } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { displaySelectionCommands, moveTemplateCommands, templateSelectionCommands, toggleSelectionFlagCommands } from "./flag-selection.js";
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

describe("toggleSelectionFlagCommands", () => {
  it("bypasses every selected node when one of them is not bypassed", () => {
    expect(toggleSelectionFlagCommands(graph, selectNodes(["/filter1", "/filter2", "/source1"]), "bypass")).toEqual([
      { type: "flag/set", path: "/filter2", flag: "bypass", value: true },
      { type: "flag/set", path: "/source1", flag: "bypass", value: true },
    ]);
  });

  it("clears bypass when every selected node has it", () => {
    expect(toggleSelectionFlagCommands(graph, selectNode("/filter1"), "bypass")).toEqual([
      { type: "flag/set", path: "/filter1", flag: "bypass", value: false },
    ]);
  });

  it("leaves dots out, and is null with nothing to flag", () => {
    expect(toggleSelectionFlagCommands(graph, selectNodes(["/dot1", "/filter2"]), "bypass")).toEqual([
      { type: "flag/set", path: "/filter2", flag: "bypass", value: true },
    ]);
    expect(toggleSelectionFlagCommands(graph, selectNode("/dot1"), "bypass")).toBeNull();
    expect(toggleSelectionFlagCommands(graph, EMPTY_SELECTION, "bypass")).toBeNull();
  });

  it("toggles template and lock the same way", () => {
    expect(toggleSelectionFlagCommands(graph, selectNodes(["/filter1", "/filter2"]), "template")).toEqual([
      { type: "flag/set", path: "/filter1", flag: "template", value: true },
      { type: "flag/set", path: "/filter2", flag: "template", value: true },
    ]);
    const locked = graphOf({ "/a": node("filter", { lock: true }), "/b": node("filter", { lock: true }) });
    expect(toggleSelectionFlagCommands(locked, selectNodes(["/a", "/b"]), "lock")).toEqual([
      { type: "flag/set", path: "/a", flag: "lock", value: false },
      { type: "flag/set", path: "/b", flag: "lock", value: false },
    ]);
  });
});

describe("displaySelectionCommands", () => {
  it("puts display on the one selected node", () => {
    expect(displaySelectionCommands(graph, selectNode("/filter2"))).toEqual([
      { type: "flag/set", path: "/filter2", flag: "display", value: true },
    ]);
  });

  it("is null with several nodes selected", () => {
    expect(displaySelectionCommands(graph, selectNodes(["/filter2", "/filter1"], "/filter2"))).toBeNull();
  });

  it("is null when the node already has it, or nothing selected can hold it", () => {
    expect(displaySelectionCommands(graph, selectNode("/source1"))).toBeNull();
    expect(displaySelectionCommands(graph, selectNode("/dot1"))).toBeNull();
    expect(displaySelectionCommands(graph, EMPTY_SELECTION)).toBeNull();
  });
});

describe("moveTemplateCommands and templateSelectionCommands", () => {
  const templated = graphOf({
    "/a": node("filter", { template: true }),
    "/b": node("filter"),
    "/c": node("filter", { template: true }),
    "/sub/d": node("filter", { template: true }),
    "/dot1": dot,
  });

  it("puts template on the node and takes it off its siblings, not off other networks", () => {
    expect(moveTemplateCommands(templated, "/b")).toEqual([
      { type: "flag/set", path: "/b", flag: "template", value: true },
      { type: "flag/set", path: "/a", flag: "template", value: false },
      { type: "flag/set", path: "/c", flag: "template", value: false },
    ]);
    expect(moveTemplateCommands(templated, "/a")).toEqual([{ type: "flag/set", path: "/c", flag: "template", value: false }]);
  });

  it("clears it on the only node that has it, and is null for a dot", () => {
    expect(moveTemplateCommands(templated, "/sub/d")).toEqual([{ type: "flag/set", path: "/sub/d", flag: "template", value: false }]);
    expect(moveTemplateCommands(templated, "/dot1")).toBeNull();
  });

  it("acts only on a selection of exactly one node", () => {
    expect(templateSelectionCommands(templated, selectNode("/b"))?.[0]).toEqual({ type: "flag/set", path: "/b", flag: "template", value: true });
    expect(templateSelectionCommands(templated, selectNodes(["/a", "/b"]))).toBeNull();
    expect(templateSelectionCommands(templated, EMPTY_SELECTION)).toBeNull();
  });
});
