// Test-only: the graphs from issues #53 and #55, one source fanned out into a concat.
import type { Command, Graph, ParmValue } from "@lovely-nodes/core";
import { buildGraph, create, display, wire } from "./build-graph.js";

/**
 * #53: `testsrc1` fanned out into `concat1` through three branches:
 * `hflip1 → hflip2` (input 0), `hflip3` (input 1), `hflip4 → crop1` (input 2).
 * The default crop halves the picture, so the segments disagree in size.
 * `scaleBack` adds `scale1` (320x240) after `crop1`, which makes them agree again.
 */
export function cropIntoConcat(options: { scaleBack?: boolean; source?: Readonly<Record<string, ParmValue>> } = {}): Graph {
  const commands: Command[] = [
    create("ffmpeg::testsrc::v1", options.source),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::crop::v1"),
    create("ffmpeg::concat::v1"),
    wire("/testsrc1", "/hflip1"),
    wire("/hflip1", "/hflip2"),
    wire("/hflip2", "/concat1", 0),
    wire("/testsrc1", "/hflip3"),
    wire("/hflip3", "/concat1", 1),
    wire("/testsrc1", "/hflip4"),
    wire("/hflip4", "/crop1"),
  ];
  if (options.scaleBack === true) {
    commands.push(create("ffmpeg::scale::v1", { w: "320", h: "240" }), wire("/crop1", "/scale1"), wire("/scale1", "/concat1", 2));
  } else {
    commands.push(wire("/crop1", "/concat1", 2));
  }
  commands.push(display("/concat1"));
  return buildGraph(commands);
}

/**
 * #55: `source` (default testsrc1) fanned out into `concat1` through
 * `hflip1 → hflip2` (input 0), `hflip3` (input 1), and `hflip4`, itself fanned out into
 * inputs 2 and 3. `before` commands come first, so a source chain can be built there;
 * `source` names the node the branches start from.
 */
export function fanOutIntoConcat(options: { before?: readonly Command[]; source?: string } = {}): Graph {
  const source = options.source ?? "/testsrc1";
  return buildGraph([
    ...(options.before ?? [create("ffmpeg::testsrc::v1")]),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::hflip::v1"),
    create("ffmpeg::concat::v1"),
    wire(source, "/hflip1"),
    wire("/hflip1", "/hflip2"),
    wire("/hflip2", "/concat1", 0),
    wire(source, "/hflip3"),
    wire("/hflip3", "/concat1", 1),
    wire(source, "/hflip4"),
    wire("/hflip4", "/concat1", 2),
    wire("/hflip4", "/concat1", 3),
    display("/concat1"),
  ]);
}
