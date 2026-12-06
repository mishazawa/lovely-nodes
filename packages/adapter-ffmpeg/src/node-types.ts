import { createRegistry, type NodeType } from "@lovely-nodes/core";

const VIDEO_IN = { accepts: ["video"] };
const VIDEO_OUT = { type: "video" };
const AUDIO_IN = { accepts: ["audio"] };
const AUDIO_OUT = { type: "audio" };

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

/**
 * A media file read with `-i <file>`: output 0 is its video stream (`[N:v]`), output 1
 * its audio stream (`[N:a]`). One `-i` per node, whichever outputs are wired.
 */
export const input: NodeType = {
  type: "ffmpeg::input::v1",
  inputs: [],
  outputs: [
    { type: "video", label: "Video" },
    { type: "audio", label: "Audio" },
  ],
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

/**
 * Writes its wired inputs to `file`, one `-map` each: input 0 video, input 1 audio. Neither
 * alone is required, but at least one must be wired (a compile problem otherwise). A file
 * writer, unrelated to core's future subnet Output node.
 */
export const output: NodeType = {
  type: "ffmpeg::output::v1",
  inputs: [
    { accepts: ["video"], label: "Video" },
    { accepts: ["audio"], label: "Audio" },
  ],
  outputs: [],
  minInputs: 0,
  parms: [{ name: "file", label: "File", type: "string", default: "output.mp4" }],
};

/** Resizes to `w`×`h`; both are ffmpeg expressions (`-2` keeps the aspect ratio, even). */
export const scale: NodeType = {
  type: "ffmpeg::scale::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "w", label: "Width", type: "string", default: "iw/2" },
    { name: "h", label: "Height", type: "string", default: "-2" },
  ],
};

/** Cuts a `w`×`h` window at `x`,`y`; the defaults keep the centre half. */
export const crop: NodeType = {
  type: "ffmpeg::crop::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "w", label: "Width", type: "string", default: "iw/2" },
    { name: "h", label: "Height", type: "string", default: "ih/2" },
    { name: "x", label: "X", type: "string", default: "(iw-ow)/2" },
    { name: "y", label: "Y", type: "string", default: "(ih-oh)/2" },
  ],
};

/** Keeps `duration` seconds from `start`; the kept part starts at time 0. */
export const trim: NodeType = {
  type: "ffmpeg::trim::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "start", label: "Start", type: "float", default: 0 },
    { name: "duration", label: "Duration", type: "float", default: 0.5 },
  ],
};

/** Converts to a constant frame rate by dropping or duplicating frames. */
export const fps: NodeType = {
  type: "ffmpeg::fps::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [{ name: "fps", label: "Frame rate", type: "float", default: 10 }],
};

/** Draws input 1 over input 0 at `x`,`y` (expressions; `W`/`H` main size, `w`/`h` overlay size). */
export const overlay: NodeType = {
  type: "ffmpeg::overlay::v1",
  inputs: [
    { accepts: ["video"], label: "Main" },
    { accepts: ["video"], label: "Overlay" },
  ],
  outputs: [VIDEO_OUT],
  minInputs: 2,
  parms: [
    { name: "x", label: "X", type: "string", default: "10" },
    { name: "y", label: "Y", type: "string", default: "10" },
  ],
};

/** Draws `text` literally at `x`,`y` with the system default font (needs fontconfig). */
export const drawtext: NodeType = {
  type: "ffmpeg::drawtext::v1",
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "text", label: "Text", type: "string", default: "lovely-nodes" },
    { name: "x", label: "X", type: "string", default: "10" },
    { name: "y", label: "Y", type: "string", default: "10" },
    { name: "fontsize", label: "Font size", type: "int", default: 24 },
    { name: "fontcolor", label: "Font color", type: "string", default: "white" },
  ],
};

/** A `sine` tone generator inside the filter graph (no `-i`); the audio test source. */
export const sine: NodeType = {
  type: "ffmpeg::sine::v1",
  inputs: [],
  outputs: [AUDIO_OUT],
  minInputs: 0,
  parms: [
    { name: "frequency", label: "Frequency", type: "float", default: 440 },
    { name: "duration", label: "Duration", type: "float", default: 1 },
    { name: "sample_rate", label: "Sample rate", type: "int", default: 44100 },
  ],
};

/** Scales the audio level by `volume`, an ffmpeg expression (`0.5`, `6dB`). */
export const volume: NodeType = {
  type: "ffmpeg::volume::v1",
  inputs: [AUDIO_IN],
  outputs: [AUDIO_OUT],
  minInputs: 1,
  parms: [{ name: "volume", label: "Volume", type: "string", default: "0.5" }],
};

/**
 * Mixes every audio stream of its multi-input into one; `duration` picks which input's
 * length the mix takes, `normalize` scales the inputs so the sum doesn't clip.
 */
export const amix: NodeType = {
  type: "ffmpeg::amix::v1",
  inputs: [],
  multiInput: { accepts: ["audio"], min: 1 },
  outputs: [AUDIO_OUT],
  parms: [
    {
      name: "duration",
      label: "Duration",
      type: "menu",
      default: "longest",
      menuItems: ["longest", "shortest", "first"],
      menuLabels: ["Longest input", "Shortest input", "First input"],
    },
    { name: "normalize", label: "Normalize", type: "toggle", default: true },
  ],
};

/** Plays the video streams of its multi-input one after another, in wire order. */
export const concat: NodeType = {
  type: "ffmpeg::concat::v1",
  inputs: [],
  multiInput: { accepts: ["video"], min: 1 },
  outputs: [VIDEO_OUT],
  parms: [],
};

/** Plays the audio streams of its multi-input one after another, in wire order. */
export const aconcat: NodeType = {
  type: "ffmpeg::aconcat::v1",
  inputs: [],
  multiInput: { accepts: ["audio"], min: 1 },
  outputs: [AUDIO_OUT],
  parms: [],
};

export const ffmpegNodeTypes: readonly NodeType[] = [
  testsrc,
  input,
  transpose,
  hflip,
  vflip,
  output,
  scale,
  crop,
  trim,
  fps,
  overlay,
  drawtext,
  sine,
  volume,
  amix,
  concat,
  aconcat,
];

export const ffmpegTypes = createRegistry(ffmpegNodeTypes);
