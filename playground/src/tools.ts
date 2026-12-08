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
];
