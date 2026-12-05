import { applyCommand, emptyGraph, type Command, type Graph } from "@lovely-nodes/core";
import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";

const commands: readonly Command[] = [
  { type: "node/create", nodeType: "ffmpeg::testsrc::v1", parent: "/" },
  { type: "node/create", nodeType: "ffmpeg::hflip::v1", parent: "/" },
  { type: "wire/connect", from: { node: "/testsrc1", output: 0 }, to: { node: "/hflip1", input: 0 } },
  { type: "flag/set", path: "/hflip1", flag: "display", value: true },
];

/** testsrc1 → hflip1 (display), built the way any app or agent would: through commands. */
export function buildTestsrcHflip(): Graph {
  let graph = emptyGraph();
  for (const command of commands) {
    const result = applyCommand(graph, command, ffmpegTypes);
    if (!result.ok) throw new Error(`${command.type} failed: ${result.error.type}`);
    graph = result.graph;
  }
  return graph;
}
