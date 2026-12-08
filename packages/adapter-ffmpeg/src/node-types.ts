import { createRegistry, type NodeType } from "@lovely-nodes/core";

const VIDEO_IN = { accepts: ["video"] };
const VIDEO_OUT = { type: "video" };
const AUDIO_IN = { accepts: ["audio"] };
const AUDIO_OUT = { type: "audio" };

/** A `testsrc2` generator inside the filter graph (no `-i`). */
export const testsrc: NodeType = {
  type: "ffmpeg::testsrc::v1",
  label: "Test Pattern",
  category: "Generate",
  description:
    "Generates a moving test picture (ffmpeg's `testsrc2`): colour bars, a gradient and a running clock. Use it to try a graph without a media file. It is made inside the filter graph, so it needs no `-i`.",
  aliases: ["testsrc2", "generator", "color bars", "source"],
  inputs: [],
  outputs: [VIDEO_OUT],
  minInputs: 0,
  parms: [
    { name: "size", label: "Size", type: "string", default: "320x240", help: "Picture size as `WIDTHxHEIGHT`, e.g. `1280x720`, or a name such as `hd720`." },
    { name: "rate", label: "Rate", type: "float", default: 25, help: "Frames per second." },
    { name: "duration", label: "Duration", type: "float", default: 1, help: "Length in seconds." },
  ],
};

/**
 * A media file read with `-i <file>`: output 0 is its video stream (`[N:v]`), output 1
 * its audio stream (`[N:a]`). One `-i` per node, whichever outputs are wired.
 */
export const input: NodeType = {
  type: "ffmpeg::input::v1",
  label: "File In",
  category: "File",
  description:
    "Reads a video or audio file (`-i <file>`). Output 0 is its video stream, output 1 its audio stream; wire whichever you need. One `-i` per node, however many outputs are wired.",
  aliases: ["read", "load", "import", "media"],
  inputs: [],
  outputs: [
    { type: "video", label: "Video" },
    { type: "audio", label: "Audio" },
  ],
  minInputs: 0,
  parms: [{ name: "file", label: "File", type: "string", default: "input.mp4", help: "Path to the file, as ffmpeg sees it (relative to where ffmpeg runs)." }],
};

export const transpose: NodeType = {
  type: "ffmpeg::transpose::v1",
  label: "Rotate 90°",
  category: "Video/Transform",
  description:
    "Turns the picture a quarter turn (ffmpeg's `transpose`), optionally mirrored. Width and height swap.",
  aliases: ["rotate", "turn"],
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
      help: "Which way to turn, and whether to also flip vertically.",
    },
  ],
};

export const hflip: NodeType = {
  type: "ffmpeg::hflip::v1",
  label: "Flip Horizontal",
  category: "Video/Transform",
  description: "Mirrors the picture left to right (ffmpeg's `hflip`). Size and timing are unchanged.",
  aliases: ["mirror"],
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [],
};

export const vflip: NodeType = {
  type: "ffmpeg::vflip::v1",
  label: "Flip Vertical",
  category: "Video/Transform",
  description: "Turns the picture upside down by mirroring it top to bottom (ffmpeg's `vflip`). Size and timing are unchanged.",
  aliases: ["upside down", "mirror"],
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
  label: "File Out",
  category: "File",
  description:
    "Writes what is wired into it to a file: input 0 is the video, input 1 the audio (one `-map` each). Wire at least one. The container and codecs follow from the file extension.",
  aliases: ["write", "save", "export", "render"],
  inputs: [
    { accepts: ["video"], label: "Video" },
    { accepts: ["audio"], label: "Audio" },
  ],
  outputs: [],
  minInputs: 0,
  parms: [{ name: "file", label: "File", type: "string", default: "output.mp4", help: "Path of the file to write; its extension picks the format (`.mp4`, `.mov`, `.wav`, …)." }],
};

/** Resizes to `w`×`h`; both are ffmpeg expressions (`-2` keeps the aspect ratio, even). */
export const scale: NodeType = {
  type: "ffmpeg::scale::v1",
  label: "Resize",
  category: "Video/Transform",
  description:
    "Changes the picture size (ffmpeg's `scale`). Width and height are expressions over the input size: `iw/2` is half the input width, `1280` a fixed size, `-2` keeps the aspect ratio with an even result.",
  aliases: ["resolution", "size"],
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "w", label: "Width", type: "string", default: "iw/2", help: "New width in pixels, or an expression: `iw` and `ih` are the input size, `-1` / `-2` follow the height keeping the aspect ratio (`-2` rounds to even)." },
    { name: "h", label: "Height", type: "string", default: "-2", help: "New height in pixels, or an expression, as for Width." },
  ],
};

/** Cuts a `w`×`h` window at `x`,`y`; the defaults keep the centre half. */
export const crop: NodeType = {
  type: "ffmpeg::crop::v1",
  label: "Crop",
  category: "Video/Transform",
  description:
    "Keeps a rectangle of the picture and drops the rest (ffmpeg's `crop`). All four values are expressions: `iw`/`ih` are the input size, `ow`/`oh` the cropped size. The defaults keep the centre half.",
  aliases: ["cut out", "region"],
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "w", label: "Width", type: "string", default: "iw/2", help: "Width of the kept rectangle: pixels or an expression over `iw`, `ih`." },
    { name: "h", label: "Height", type: "string", default: "ih/2", help: "Height of the kept rectangle: pixels or an expression over `iw`, `ih`." },
    { name: "x", label: "X", type: "string", default: "(iw-ow)/2", help: "Left edge of the rectangle, from the left of the picture; `(iw-ow)/2` centres it." },
    { name: "y", label: "Y", type: "string", default: "(ih-oh)/2", help: "Top edge of the rectangle, from the top of the picture; `(ih-oh)/2` centres it." },
  ],
};

/** Keeps `duration` seconds from `start`; the kept part starts at time 0. */
export const trim: NodeType = {
  type: "ffmpeg::trim::v1",
  label: "Trim",
  category: "Video/Time",
  description:
    "Keeps a stretch of the video: `duration` seconds starting at `start` (ffmpeg's `trim`, then `setpts` so the kept part starts at time 0).",
  aliases: ["cut", "clip", "range"],
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "start", label: "Start", type: "float", default: 0, help: "Where the kept part begins, in seconds from the start of the input." },
    { name: "duration", label: "Duration", type: "float", default: 0.5, help: "How long the kept part is, in seconds." },
  ],
};

/** Converts to a constant frame rate by dropping or duplicating frames. */
export const fps: NodeType = {
  type: "ffmpeg::fps::v1",
  label: "Frame Rate",
  category: "Video/Time",
  description: "Converts the video to a constant frame rate by dropping or repeating frames (ffmpeg's `fps`). Speed is unchanged.",
  aliases: ["retime"],
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [{ name: "fps", label: "Frame rate", type: "float", default: 10, help: "Frames per second of the output, e.g. `24`, `25`, `30`." }],
};

/** Draws input 1 over input 0 at `x`,`y` (expressions; `W`/`H` main size, `w`/`h` overlay size). */
export const overlay: NodeType = {
  type: "ffmpeg::overlay::v1",
  label: "Overlay",
  category: "Video/Composite",
  description:
    "Draws the Overlay input on top of the Main input (ffmpeg's `overlay`): a logo, a picture in picture, a watermark. The result has the Main input's size.",
  aliases: ["composite", "picture in picture", "pip", "watermark", "layer"],
  inputs: [
    { accepts: ["video"], label: "Main" },
    { accepts: ["video"], label: "Overlay" },
  ],
  outputs: [VIDEO_OUT],
  minInputs: 2,
  parms: [
    { name: "x", label: "X", type: "string", default: "10", help: "Left edge of the overlay in pixels, or an expression: `W`/`H` main size, `w`/`h` overlay size; `W-w-10` is 10 px from the right." },
    { name: "y", label: "Y", type: "string", default: "10", help: "Top edge of the overlay in pixels, or an expression as for X; `H-h-10` is 10 px from the bottom." },
  ],
};

/** Draws `text` literally at `x`,`y` with the system default font (needs fontconfig). */
export const drawtext: NodeType = {
  type: "ffmpeg::drawtext::v1",
  label: "Draw Text",
  category: "Video/Composite",
  description:
    "Writes a line of text over the picture (ffmpeg's `drawtext`) with the system's default font. The text is taken literally: no `%{…}` expansion.",
  aliases: ["text", "title", "caption", "label", "font"],
  inputs: [VIDEO_IN],
  outputs: [VIDEO_OUT],
  minInputs: 1,
  parms: [
    { name: "text", label: "Text", type: "string", default: "lovely-nodes", help: "What to write, shown exactly as typed." },
    { name: "x", label: "X", type: "string", default: "10", help: "Left edge of the text in pixels, or an expression: `w`/`h` picture size, `tw`/`th` text size; `(w-tw)/2` centres it." },
    { name: "y", label: "Y", type: "string", default: "10", help: "Top edge of the text in pixels, or an expression as for X; `h-th-10` is 10 px from the bottom." },
    { name: "fontsize", label: "Font size", type: "int", default: 24, help: "Text height in pixels." },
    { name: "fontcolor", label: "Font color", type: "string", default: "white", help: "A colour name (`white`, `red`), `#RRGGBB`, optionally with `@0.5` for transparency." },
  ],
};

/** A `sine` tone generator inside the filter graph (no `-i`); the audio test source. */
export const sine: NodeType = {
  type: "ffmpeg::sine::v1",
  label: "Sine Tone",
  category: "Generate",
  description:
    "Generates a pure tone (ffmpeg's `sine`). Use it to try audio without a media file. It is made inside the filter graph, so it needs no `-i`.",
  aliases: ["tone", "beep", "oscillator", "source"],
  inputs: [],
  outputs: [AUDIO_OUT],
  minInputs: 0,
  parms: [
    { name: "frequency", label: "Frequency", type: "float", default: 440, help: "Pitch in hertz; 440 is the A above middle C." },
    { name: "duration", label: "Duration", type: "float", default: 1, help: "Length in seconds." },
    { name: "sample_rate", label: "Sample rate", type: "int", default: 44100, help: "Samples per second, e.g. `44100` or `48000`." },
  ],
};

/** Scales the audio level by `volume`, an ffmpeg expression (`0.5`, `6dB`). */
export const volume: NodeType = {
  type: "ffmpeg::volume::v1",
  label: "Volume",
  category: "Audio",
  description: "Makes the audio louder or quieter (ffmpeg's `volume`).",
  aliases: ["gain", "loudness", "level"],
  inputs: [AUDIO_IN],
  outputs: [AUDIO_OUT],
  minInputs: 1,
  parms: [{ name: "volume", label: "Volume", type: "string", default: "0.5", help: "A factor (`0.5` half, `2` double) or decibels (`6dB`, `-3dB`)." }],
};

/**
 * Mixes every audio stream of its multi-input into one; `duration` picks which input's
 * length the mix takes, `normalize` scales the inputs so the sum doesn't clip.
 */
export const amix: NodeType = {
  type: "ffmpeg::amix::v1",
  label: "Audio Mix",
  category: "Audio",
  description: "Plays every audio stream wired into it at the same time, mixed into one (ffmpeg's `amix`).",
  aliases: ["mix", "merge audio", "sum"],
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
      help: "Which input decides how long the mix is.",
    },
    { name: "normalize", label: "Normalize", type: "toggle", default: true, help: "Turn each input down so the sum does not clip. Off keeps every input at its own level." },
  ],
};

/** Plays the video streams of its multi-input one after another, in wire order. */
export const concat: NodeType = {
  type: "ffmpeg::concat::v1",
  label: "Concatenate Video",
  category: "Video/Time",
  description:
    "Plays the video streams wired into it one after another, in wire order (ffmpeg's `concat`). Every piece must have the same size and pixel aspect; the compile reports a mismatch.",
  aliases: ["join", "append", "sequence", "splice"],
  inputs: [],
  multiInput: { accepts: ["video"], min: 1 },
  outputs: [VIDEO_OUT],
  parms: [],
};

/** Plays the audio streams of its multi-input one after another, in wire order. */
export const aconcat: NodeType = {
  type: "ffmpeg::aconcat::v1",
  label: "Concatenate Audio",
  category: "Audio",
  description: "Plays the audio streams wired into it one after another, in wire order (ffmpeg's `concat` with `a=1`).",
  aliases: ["join audio", "append audio", "sequence"],
  inputs: [],
  multiInput: { accepts: ["audio"], min: 1 },
  outputs: [AUDIO_OUT],
  parms: [],
};

/**
 * Starts a block (ADR 0030): the nodes between it and the Block End its `block` parm
 * names are repeated by the compile. Emits nothing; the compile removes it.
 */
export const blockBegin: NodeType = {
  type: "ffmpeg::block_begin::v1",
  label: "Block Begin",
  category: "Utility",
  description:
    "Starts a block of nodes to repeat. Wire the stream into it, the nodes to repeat after it, and their result into the Block End its Block End parm names. The compile writes those nodes out once per iteration, each pass reading the one before; the Block Begin itself makes no filter.",
  aliases: ["loop", "repeat", "for each", "iterate", "feedback"],
  inputs: [{ accepts: ["video", "audio"], label: "Input", help: "The video or audio stream the first iteration reads." }],
  outputs: [
    {
      type: "*",
      label: "Iteration",
      help: "What each iteration reads: the input on the first pass, the previous pass's result after that. Its type is the input's.",
    },
  ],
  minInputs: 1,
  parms: [
    {
      name: "block",
      label: "Block End",
      type: "node",
      default: "",
      help: "Path to the Block End that closes this block, e.g. `../block_end1`. Must name a Block End in the same network.",
      nodeTypes: ["ffmpeg::block_end"],
    },
  ],
  block: { role: "begin", link: "block" },
};

/**
 * Ends a block (ADR 0030): its result is the last iteration's. Emits nothing; the
 * compile unrolls the block and removes it.
 */
export const blockEnd: NodeType = {
  type: "ffmpeg::block_end::v1",
  label: "Block End",
  category: "Utility",
  description:
    "Ends a block started by a Block Begin and sets how many times the nodes between them run. Its output is the last iteration's result; with 0 iterations it passes the Block Begin's input through. Makes no filter of its own.",
  aliases: ["loop end", "repeat", "iterations"],
  inputs: [{ accepts: ["video", "audio"], label: "Result", help: "The result of one iteration: the last node of the repeated part." }],
  outputs: [{ type: "*", label: "Result", help: "The last iteration's result. Its type is the input's." }],
  minInputs: 1,
  parms: [
    {
      name: "iterations",
      label: "Iterations",
      type: "int",
      default: 1,
      range: [0, 10],
      help: "How many times the block runs, each pass on the previous one's result. 0 passes the input through; at most 1000.",
    },
  ],
  block: { role: "end" },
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
  blockBegin,
  blockEnd,
];

export const ffmpegTypes = createRegistry(ffmpegNodeTypes);
