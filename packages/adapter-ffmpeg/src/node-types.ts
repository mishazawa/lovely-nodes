import { createRegistry, type NodeType } from "@lovely-nodes/core";

const VIDEO_IN = { accepts: ["video"] };
const VIDEO_OUT = { type: "video" };

/** A `testsrc2` generator inside the filter graph (no `-i`). */
export const testsrc: NodeType = {
  type: "ffmpeg::testsrc::v1",
  inputs: [],
  outputs: [VIDEO_OUT],
  minInputs: 0,
  parms: [
    { name: "size", label: "Size", type: "string", default: "320x240" },
    { name: "rate", label: "Rate", type: "float", default: 25 },
    { name: "duration", label: "Duration", type: "float", default: 1 },
  ],
};

/** A video file read with `-i <file>`. */
export const input: NodeType = {
  type: "ffmpeg::input::v1",
  inputs: [],
  outputs: [VIDEO_OUT],
  minInputs: 0,
  parms: [{ name: "file", label: "File", type: "string", default: "input.mp4" }],
};

export const transpose: NodeType = {
  type: "ffmpeg::transpose::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    {
      name: "dir",
      label: "Direction",
      type: "menu",
      default: "clock",
      menuItems: ["clock", "cclock", "clock_flip", "cclock_flip"],
      menuLabels: ["Clockwise", "Counter-clockwise", "Clockwise + flip", "Counter-clockwise + flip"],
    },
  ],
};

export const hflip: NodeType = {
  type: "ffmpeg::hflip::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [],
};

export const vflip: NodeType = {
  type: "ffmpeg::vflip::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [],
};

/** Writes its input to `file`. A file writer, unrelated to core's future subnet Output node. */
export const output: NodeType = {
  type: "ffmpeg::output::v1",
  inputs: [VIDEO_IN],
  outputs: [],
  minInputs: 1,
  parms: [{ name: "file", label: "File", type: "string", default: "output.mp4" }],
};

export const ffmpegNodeTypes: readonly NodeType[] = [testsrc, input, transpose, hflip, vflip, output];

export const ffmpegTypes = createRegistry(ffmpegNodeTypes);
