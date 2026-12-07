import { SUBNET_INPUT_TYPE, SUBNET_OUTPUT_TYPE, SUBNET_TYPE, applyTransaction, emptyGraph, type Command, type Graph } from "@lovely-nodes/core";
import { compile } from "@lovely-nodes/adapter-ffmpeg";
import { describe, expect, it } from "vitest";
import { buildSampleGraph } from "./build-graph.js";
import { displayNodeOf, shownNodeCaption } from "./viewer.js";
import { playgroundTypes } from "./types.js";

function createIn(parent: string, nodeType: string, name: string): Command {
  return { type: "node/create", nodeType, parent, name };
}

function wire(from: string, to: string): Command {
  return { type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input: 0 } };
}

function display(path: string): Command {
  return { type: "flag/set", path, flag: "display", value: true };
}

function build(commands: readonly Command[]): Graph {
  const result = applyTransaction(emptyGraph(), commands, playgroundTypes);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.graph;
}

/** testsrc1 → sub1[in1 → hflip1 → vflip1, hflip1 → out1] → transpose1, displaying transpose1 at the root and vflip1 inside. */
const graph = (): Graph =>
  build([
    createIn("/", "ffmpeg::testsrc::v1", "testsrc1"),
    createIn("/", SUBNET_TYPE, "sub1"),
    createIn("/sub1", SUBNET_INPUT_TYPE, "in1"),
    createIn("/sub1", "ffmpeg::hflip::v1", "hflip1"),
    createIn("/sub1", "ffmpeg::vflip::v1", "vflip1"),
    createIn("/sub1", SUBNET_OUTPUT_TYPE, "out1"),
    createIn("/", "ffmpeg::transpose::v1", "transpose1"),
    wire("/testsrc1", "/sub1"),
    wire("/sub1/in1", "/sub1/hflip1"),
    wire("/sub1/hflip1", "/sub1/vflip1"),
    wire("/sub1/hflip1", "/sub1/out1"),
    wire("/sub1", "/transpose1"),
    display("/transpose1"),
    display("/sub1/vflip1"),
  ]);

describe("displayNodeOf", () => {
  it("is the root's display node at /", () => {
    expect(displayNodeOf(graph(), "/")).toBe("/transpose1");
  });

  it("is the subnet's display node inside a subnet, not what feeds its subnet_output", () => {
    expect(displayNodeOf(graph(), "/sub1")).toBe("/sub1/vflip1");
  });

  it("is undefined in a network without a display node", () => {
    expect(displayNodeOf(emptyGraph(), "/")).toBeUndefined();
  });
});

describe("shownNodeCaption", () => {
  it("names a node outside the root network", () => {
    expect(shownNodeCaption("/sub1/vflip1")).toBe("/sub1/vflip1");
  });

  it("names nothing for a root node or no node", () => {
    expect(shownNodeCaption("/transpose1")).toBeNull();
    expect(shownNodeCaption(undefined)).toBeNull();
  });
});

describe("the sample graph", () => {
  it("compiles the display node of each of its networks", () => {
    const sample = buildSampleGraph();
    for (const network of ["/", "/grade", "/grade/flips"]) {
      const target = displayNodeOf(sample, network);
      expect(target).toBeDefined();
      expect(compile(sample, playgroundTypes, { target }).ok).toBe(true);
    }
  });
});
