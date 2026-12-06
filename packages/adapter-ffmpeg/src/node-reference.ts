import { nodeReferenceMarkdown } from "@lovely-nodes/core";
import { ffmpegNodeTypes } from "./node-types.js";

/** The ffmpeg node reference, `docs/nodes/ffmpeg.md`; a test keeps that file equal to this. */
export function ffmpegNodeReference(): string {
  return nodeReferenceMarkdown(ffmpegNodeTypes, {
    title: "ffmpeg nodes",
    intro: [
      "Every node the ffmpeg adapter registers. Each one compiles to an ffmpeg filter (named in its description) or to an `-i` / output file.",
      "",
      "In the Tab menu, type a node's label, its short name, an alias, or the initials of its label: `fh` finds Flip Horizontal, `cv` Concatenate Video, `dt` Draw Text. New nodes are named after the short name (`hflip1`), which is also what ffmpeg's log shows (`hflip@hflip1`).",
      "",
      "Expressions: parms shown as text that take numbers (`iw/2`, `W-w-10`) are ffmpeg expressions, passed through as typed.",
      "",
      "This page is generated from `packages/adapter-ffmpeg/src/node-types.ts`. Edit the node types, then run `npx vitest run -u packages/adapter-ffmpeg/src/node-reference.test.ts` to rewrite it.",
    ].join("\n"),
  });
}
