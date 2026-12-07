import { applyTransaction, emptyGraph, type Command, type Graph } from "@lovely-nodes/core";
import { playgroundTypes } from "./types.js";

const create = (nodeType: string, name: string, parent = "/"): Command => ({ type: "node/create", nodeType, parent, name });
const connect = (from: string, to: string, input = 0): Command => ({
  type: "wire/connect",
  from: { node: from, output: 0 },
  to: { node: to, input },
});

/**
 * A small network that shows every stage 1 look: a chain to the display node,
 * a fan-out, a bypassed node, and a node with an empty required input (a problem);
 * plus a subnet with a subnet inside (`/ › grade › flips`) to navigate.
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
  // `/grade`: input 1 ← testsrc1, then vflip1 and the subnet `flips` on the way to its output.
  create("core::subnet::v1", "grade"),
  connect("/testsrc1", "/grade"),
  create("core::subnet_input::v1", "subnet_input1", "/grade"),
  create("ffmpeg::vflip::v1", "vflip1", "/grade"),
  create("core::subnet::v1", "flips", "/grade"),
  create("core::subnet_output::v1", "subnet_output1", "/grade"),
  connect("/grade/subnet_input1", "/grade/vflip1"),
  connect("/grade/vflip1", "/grade/flips"),
  connect("/grade/flips", "/grade/subnet_output1"),
  // Display on the end of the chain, so entering `/grade` shows a command at once.
  { type: "flag/set", path: "/grade/flips", flag: "display", value: true },
  // `/grade/flips` has no subnet_output: its display node is what it outputs.
  create("core::subnet_input::v1", "subnet_input1", "/grade/flips"),
  create("ffmpeg::hflip::v1", "hflip1", "/grade/flips"),
  create("ffmpeg::transpose::v1", "transpose1", "/grade/flips"),
  connect("/grade/flips/subnet_input1", "/grade/flips/hflip1"),
  connect("/grade/flips/hflip1", "/grade/flips/transpose1"),
  { type: "flag/set", path: "/grade/flips/transpose1", flag: "display", value: true },
];

export function buildSampleGraph(): Graph {
  const result = applyTransaction(emptyGraph(), commands, playgroundTypes);
  if (!result.ok) throw new Error(`sample graph failed: ${result.error.type}`);
  return result.graph;
}
