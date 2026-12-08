import { createRegistry, type Graph, type NodeTypeRegistry } from "@lovely-nodes/core";

/** A node type with one parm of every kind, plus a source to wire into it. */
export const parmTypes: NodeTypeRegistry = createRegistry([
  { type: "test::source::v1", inputs: [], outputs: [{ type: "video" }], parms: [] },
  // A fixed input, then a multi-input (its wires are inputs 1, 2, …).
  {
    type: "test::blend::v1",
    inputs: [{ accepts: ["video"], label: "Base" }],
    multiInput: { accepts: ["video"], label: "Layer", min: 2, help: "Laid over the base in wire order." },
    outputs: [{ type: "video" }],
    parms: [],
  },
  // A button parm (ADR 0026) between two parms that hold values.
  {
    type: "test::cache::v1",
    inputs: [{ accepts: ["video"] }],
    outputs: [{ type: "video" }],
    minInputs: 0,
    parms: [
      { name: "file", label: "File", type: "string", default: "cache.bin" },
      { name: "save", label: "Save to Cache", type: "button", help: "Stores what comes in, in the host's memory." },
      { name: "reload", type: "button" },
    ],
  },
  { type: "test::merge::v1", inputs: [], multiInput: { accepts: ["video"] }, outputs: [{ type: "video" }], parms: [] },
  {
    type: "test::knobs::v1",
    label: "Knob Box",
    description: "Every kind of parm, for tests.",
    inputs: [{ accepts: ["video"], label: "Main", help: "The picture the knobs act on." }, { accepts: ["video"] }],
    outputs: [{ type: "video" }],
    minInputs: 1,
    parms: [
      { name: "count", label: "Count", type: "int", default: 3, help: "How many copies." },
      { name: "gain", type: "float", default: 0.5 },
      { name: "title", label: "Title", type: "string", default: "hello" },
      { name: "loop", label: "Loop", type: "toggle", default: false },
      {
        name: "dir",
        label: "Direction",
        type: "menu",
        default: "clock",
        menuItems: ["clock", "cclock"],
        menuLabels: ["Clockwise", "Counter-clockwise"],
      },
    ],
  },
]);

export const knobsParms = { count: 3, gain: 0.5, title: "hello", loop: false, dir: "clock" };

/** `/src` wired into input 0 of `/knobs`, which has the display flag. */
export function knobsGraph(): Graph {
  return {
    nodes: {
      "/src": { type: "test::source::v1", parms: {}, flags: {} },
      "/knobs": { type: "test::knobs::v1", parms: knobsParms, flags: { display: true } },
    },
    wires: [{ from: { node: "/src", output: 0 }, to: { node: "/knobs", input: 0 } }],
  };
}

/** `/blend` with `/a` in its fixed input and `/a`, `/b`, `/c` as layers (inputs 1, 2, 3); `/m` an empty merge. */
export function blendGraph(): Graph {
  const source = { type: "test::source::v1", parms: {}, flags: {} };
  const wire = (from: string, input: number) => ({ from: { node: from, output: 0 }, to: { node: "/blend", input } });
  return {
    nodes: {
      "/a": source,
      "/b": source,
      "/c": source,
      "/blend": { type: "test::blend::v1", parms: {}, flags: { display: true } },
      "/m": { type: "test::merge::v1", parms: {}, flags: {} },
    },
    wires: [wire("/a", 0), wire("/a", 1), wire("/b", 2), wire("/c", 3)],
  };
}

/** `/cache1`, a node with two buttons and a string parm, holding only the string. */
export function cacheGraph(): Graph {
  return { nodes: { "/cache1": { type: "test::cache::v1", parms: { file: "cache.bin" }, flags: { display: true } } }, wires: [] };
}
