import { applyTransaction, emptyGraph, type Command, type Graph } from "@lovely-nodes/core";
import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";

const create = (nodeType: string, name: string): Command => ({ type: "node/create", nodeType, parent: "/", name });
const connect = (from: string, to: string, input = 0): Command => ({
  type: "wire/connect",
  from: { node: from, output: 0 },
  to: { node: to, input },
});

/**
 * A small network that shows every stage 1 look: a chain to the display node,
 * a fan-out, a bypassed node, and a node with an empty required input (a problem).
 * Built the way any app or agent would: through commands.
 */
const commands: readonly Command[] = [
  create("ffmpeg::testsrc::v1", "testsrc1"),
  create("ffmpeg::hflip::v1", "hflip1"),
  create("ffmpeg::hflip::v1", "hflip2"),
  create("ffmpeg::hflip::v1", "hflip3"),
  create("ffmpeg::hflip::v1", "hflip4"),
  create("ffmpeg::hflip::v1", "hflip5"),
  connect("/testsrc1", "/hflip1"),
  connect("/hflip1", "/hflip2"),
  connect("/testsrc1", "/hflip3"),
  connect("/hflip3", "/hflip4"),
  { type: "flag/set", path: "/hflip4", flag: "bypass", value: true },
  { type: "flag/set", path: "/hflip2", flag: "display", value: true },
];

export function buildSampleGraph(): Graph {
  const result = applyTransaction(emptyGraph(), commands, ffmpegTypes);
  if (!result.ok) throw new Error(`sample graph failed: ${result.error.type}`);
  return result.graph;
}
