import { createRegistry, type NodeType } from "@lovely-nodes/core";

export const testsrc: NodeType = {
  type: "ffmpeg::testsrc::v1",
  inputs: [],
  outputs: [{ type: "video" }],
  parms: [
    { name: "size", label: "Size", type: "string", default: "320x240" },
    { name: "rate", label: "Rate", type: "float", default: 25 },
    { name: "duration", label: "Duration", type: "float", default: 1 },
  ],
};

export const hflip: NodeType = {
  type: "ffmpeg::hflip::v1",
  inputs: [{ accepts: ["video"] }],
  outputs: [{ type: "video" }],
  parms: [],
};

export const ffmpegNodeTypes: readonly NodeType[] = [testsrc, hflip];

export const ffmpegTypes = createRegistry(ffmpegNodeTypes);
