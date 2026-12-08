import { createRegistry, type GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION } from "./scene.js";
import { selectNode, selectWire } from "./selection.js";
import { passesTabFilter, tabFilterOutputType, tabFilterThrough, type TabFilterInput, type TabMenuFilter } from "./tab-filter.js";
import { tabMenuItems } from "./tab-search.js";

// Every ffmpeg type is video today, so the filter is tested with a fake
// registry that mixes video and audio.
const types = createRegistry([
  { type: "fake::vsrc::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  { type: "fake::asrc::v1", inputs: [], outputs: [{ type: "audio" }], parms: [] },
  { type: "fake::vflip::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
  { type: "fake::volume::v1", inputs: [{ accepts: ["audio"] }], outputs: [{ type: "audio" }], parms: [] },
  // Accepts audio only on its second input.
  { type: "fake::mux::v1", inputs: [{ accepts: ["video"] }, { accepts: ["audio"] }], outputs: [{ type: "video" }], parms: [] },
  { type: "fake::null::v1", inputs: [{ accepts: ["*"] }], outputs: [{ type: "video" }], parms: [] },
  { type: "fake::sink::v1", inputs: [{ accepts: ["video", "audio"] }], outputs: [], parms: [] },
]);

function node(name: string): GraphNode {
  return { type: `fake::${name}::v1`, parms: {}, flags: {} };
}

const graph = {
  nodes: { "/vsrc1": node("vsrc"), "/asrc1": node("asrc"), "/sink1": node("sink"), "/sub": node("vsrc"), "/sub/v1": node("vsrc"), "/odd1": { type: "fake::gone::v1", parms: {}, flags: {} } },
  wires: [],
};

function outputType(selected: string | null, network = "/"): string | null {
  const input: TabFilterInput = { graph, types, network, selection: selected === null ? EMPTY_SELECTION : selectNode(selected) };
  return tabFilterOutputType(input);
}

function labels(filter: TabMenuFilter, query = ""): string[] {
  return tabMenuItems(types, query, filter).map((item) => item.label);
}

describe("tabFilterOutputType", () => {
  it("is the selected node's output-0 type", () => {
    expect(outputType("/vsrc1")).toBe("video");
    expect(outputType("/asrc1")).toBe("audio");
  });

  it("is null with no selection", () => {
    expect(outputType(null)).toBeNull();
  });

  it("is null for a selected node with no outputs", () => {
    expect(outputType("/sink1")).toBeNull();
  });

  it("is null for a node outside the shown network or of an unknown type", () => {
    expect(outputType("/sub/v1")).toBeNull();
    expect(outputType("/sub/v1", "/sub")).toBe("video");
    expect(outputType("/odd1")).toBeNull();
  });
});

describe("the Tab filter opened from a dragged wire", () => {
  it("filters by the wire's output, not the selection, and never as an insert", () => {
    const input: TabFilterInput = { graph, types, network: "/", selection: selectNode("/vsrc1"), from: { node: "/asrc1", output: 0 } };
    expect(tabFilterOutputType(input)).toBe("audio");
    const wired: TabFilterInput = { ...input, selection: selectWire({ node: "/sink1", input: 0 }) };
    expect(tabFilterThrough(wired)).toBe(false);
  });
});

describe("tabMenuItems with a port filter", () => {
  it("offers only types with an input accepting the selected output type", () => {
    expect(labels({ outputType: "audio", showAll: false })).toEqual(["mux", "null", "sink", "volume"]);
    expect(labels({ outputType: "video", showAll: false })).toEqual(["mux", "null", "sink", "vflip"]);
  });

  it("lets an input accepting `*` through for any type", () => {
    expect(labels({ outputType: "subtitle", showAll: false })).toEqual(["null"]);
  });

  it("offers every type when nothing is selected", () => {
    expect(labels({ outputType: null, showAll: false })).toEqual(["asrc", "mux", "null", "sink", "vflip", "volume", "vsrc"]);
    expect(tabMenuItems(types, "").length).toBe(7);
  });

  it("offers every type when show-all is on", () => {
    expect(labels({ outputType: "audio", showAll: true })).toEqual(["asrc", "mux", "null", "sink", "vflip", "volume", "vsrc"]);
  });

  it("applies the search after the port filter", () => {
    expect(labels({ outputType: "audio", showAll: false }, "vo")).toEqual(["volume"]);
    expect(labels({ outputType: "audio", showAll: false }, "src")).toEqual([]);
    expect(labels({ outputType: "audio", showAll: true }, "src")).toEqual(["asrc", "vsrc"]);
  });
});

describe("Tab menu on a selected wire", () => {
  const wired = {
    nodes: { "/asrc1": node("asrc"), "/volume1": node("volume") },
    wires: [{ from: { node: "/asrc1", output: 0 }, to: { node: "/volume1", input: 0 } }],
  };
  const onWire: TabFilterInput = { graph: wired, types, network: "/", selection: selectWire({ node: "/volume1", input: 0 }) };

  it("filters by the wire's type and asks for types with an input and an output", () => {
    expect(tabFilterOutputType(onWire)).toBe("audio");
    expect(tabFilterThrough(onWire)).toBe(true);
    expect(tabFilterThrough({ ...onWire, network: "/sub" })).toBe(false);
    expect(tabFilterThrough({ ...onWire, selection: selectNode("/asrc1") })).toBe(false);
  });

  it("never offers a type without an input or an output; show-all lifts only the type filter", () => {
    expect(labels({ outputType: "audio", showAll: false, through: true })).toEqual(["mux", "null", "volume"]);
    expect(labels({ outputType: "audio", showAll: true, through: true })).toEqual(["mux", "null", "vflip", "volume"]);
    expect(labels({ outputType: null, showAll: false, through: true })).toEqual(["mux", "null", "vflip", "volume"]);
  });
});

describe("passesTabFilter", () => {
  it("rejects a type with no inputs while filtering", () => {
    expect(passesTabFilter(types, "fake::vsrc::v1", { outputType: "video", showAll: false })).toBe(false);
    expect(passesTabFilter(types, "fake::vsrc::v1", { outputType: null, showAll: false })).toBe(true);
  });

  it("lets a type through on its multi-input", () => {
    const withMerge = createRegistry([
      { type: "fake::amerge::v1", inputs: [], multiInput: { accepts: ["audio"] }, outputs: [{ type: "audio" }], parms: [] },
    ]);
    expect(passesTabFilter(withMerge, "fake::amerge::v1", { outputType: "audio", showAll: false })).toBe(true);
    expect(passesTabFilter(withMerge, "fake::amerge::v1", { outputType: "video", showAll: false })).toBe(false);
  });
});

describe("tabFilterOutputType through a block's `*` outputs (ADR 0030)", () => {
  const blockTypes = createRegistry([
    { type: "fake::vsrc::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
    { type: "fake::vflip::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
    {
      type: "fake::begin::v1",
      inputs: [{ accepts: ["*"] }],
      outputs: [{ type: "*" }],
      parms: [{ name: "block", type: "node", default: "" }],
      block: { role: "begin", link: "block" },
    },
    { type: "fake::end::v1", inputs: [{ accepts: ["*"] }], outputs: [{ type: "*" }], parms: [], block: { role: "end" } },
  ]);
  const fed = {
    nodes: {
      "/vsrc1": node("vsrc"),
      "/begin1": { type: "fake::begin::v1", parms: { block: "../end1" }, flags: {} },
      "/end1": { type: "fake::end::v1", parms: {}, flags: {} },
    },
    wires: [
      { from: { node: "/vsrc1", output: 0 }, to: { node: "/begin1", input: 0 } },
      { from: { node: "/begin1", output: 0 }, to: { node: "/end1", input: 0 } },
    ],
  };
  const unfed = { ...fed, wires: fed.wires.slice(1) };

  function typeFor(graphIn: typeof fed, selection: TabFilterInput["selection"]): string | null {
    return tabFilterOutputType({ graph: graphIn, types: blockTypes, network: "/", selection });
  }

  it("is the type reaching the begin, for its wire into the end and for the begin selected", () => {
    expect(typeFor(fed, selectWire({ node: "/end1", input: 0 }))).toBe("video");
    expect(typeFor(fed, selectNode("/begin1"))).toBe("video");
    expect(typeFor(fed, selectNode("/end1"))).toBe("video");
    expect(passesTabFilter(blockTypes, "fake::vflip::v1", { outputType: "video", showAll: false, through: true })).toBe(true);
  });

  it("is null, so every type shows, when nothing reaches the begin", () => {
    expect(typeFor(unfed, selectWire({ node: "/end1", input: 0 }))).toBeNull();
    expect(typeFor(unfed, selectNode("/begin1"))).toBeNull();
  });
});
