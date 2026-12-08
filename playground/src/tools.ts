import type { NodeTool } from "@lovely-nodes/editor";

/**
 * The node tools the playground's Tab menu offers beside the node types (ADR 0030).
 * "For Loop" is ffmpeg's block ready to use: a Block Begin wired into a Block End
 * that its Block End parm names; wire a stream into the begin and put the nodes to
 * repeat between the two. A paste renames them where the names are taken, and the
 * begin's path follows its end.
 */
export const playgroundTools: readonly NodeTool[] = [
  {
    name: "forloop",
    label: "For Loop",
    description: "A Block Begin and a Block End, wired and linked: put the nodes to repeat between them.",
    aliases: ["block", "loop", "repeat"],
    category: "Utility",
    fragment: {
      graph: {
        nodes: {
          "/block_begin1": { type: "ffmpeg::block_begin::v1", parms: { block: "../block_end1" }, flags: {} },
          "/block_end1": { type: "ffmpeg::block_end::v1", parms: { iterations: 3 }, flags: {} },
        },
        wires: [{ from: { node: "/block_begin1", output: 0 }, to: { node: "/block_end1", input: 0 } }],
      },
      positions: { "/block_begin1": { x: 0, y: 0 }, "/block_end1": { x: 0, y: 120 } },
    },
  },
  {
    name: "sopdemo",
    label: "SOP Demo",
    description: "A small network of the demo nodes, wired as in Houdini: every parm kind, folders, ramps, Disable / Hide When, node looks and port help.",
    aliases: ["demo", "showcase", "parms"],
    category: "Demo",
    fragment: {
      graph: {
        nodes: {
          "/rock": { type: "demo::file::v1", parms: {}, flags: {} },
          "/mountain1": { type: "demo::mountain::v1", parms: {}, flags: {} },
          "/remap1": { type: "demo::attribremap::v1", parms: {}, flags: {} },
          "/merge_in": { type: "demo::object_merge::v1", parms: { numobj: 1, objpath1: "../rock" }, flags: {} },
          "/copy1": { type: "demo::copytopoints::v1", parms: {}, flags: {} },
          "/merge1": { type: "demo::merge::v1", parms: {}, flags: {} },
          "/OUT": { type: "demo::output::v1", parms: {}, flags: {} },
        },
        wires: [
          { from: { node: "/rock", output: 0 }, to: { node: "/mountain1", input: 0 } },
          { from: { node: "/mountain1", output: 0 }, to: { node: "/remap1", input: 0 } },
          { from: { node: "/remap1", output: 0 }, to: { node: "/copy1", input: 0 } },
          { from: { node: "/merge_in", output: 0 }, to: { node: "/copy1", input: 1 } },
          { from: { node: "/copy1", output: 0 }, to: { node: "/merge1", input: 0 } },
          { from: { node: "/rock", output: 0 }, to: { node: "/merge1", input: 1 } },
          { from: { node: "/merge1", output: 0 }, to: { node: "/OUT", input: 0 } },
        ],
      },
      positions: {
        "/rock": { x: 0, y: 0 },
        "/mountain1": { x: 0, y: 110 },
        "/remap1": { x: 0, y: 220 },
        "/merge_in": { x: 260, y: 220 },
        "/copy1": { x: 100, y: 330 },
        "/merge1": { x: 100, y: 440 },
        "/OUT": { x: 100, y: 550 },
      },
    },
  },
];
