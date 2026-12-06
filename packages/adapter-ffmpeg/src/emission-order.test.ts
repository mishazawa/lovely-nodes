import { createRegistry, type Graph, type GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { emissionOrder } from "./emission-order.js";
import { ffmpegNodeTypes } from "./node-types.js";

const types = createRegistry([
  ...ffmpegNodeTypes,
  { type: "test::stack::v1", inputs: [{ accepts: ["video"] }, { accepts: ["video"] }], outputs: [{ type: "video" }], parms: [] },
]);
const source: GraphNode = { type: "ffmpeg::testsrc::v1", parms: {}, flags: {} };
const flip: GraphNode = { type: "ffmpeg::hflip::v1", parms: {}, flags: {} };
const stack: GraphNode = { type: "test::stack::v1", parms: {}, flags: {} };

describe("emissionOrder", () => {
  it("lists a chain sources first", () => {
    const graph: Graph = {
      nodes: { "/src": source, "/a": flip, "/b": flip },
      wires: [
        { from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } },
        { from: { node: "/src", output: 0 }, to: { node: "/a", input: 0 } },
      ],
    };
    expect(emissionOrder(graph, types, ["/b"])).toEqual(["/src", "/a", "/b"]);
  });

  it("skips bypassed nodes", () => {
    const graph: Graph = {
      nodes: { "/src": source, "/a": { ...flip, flags: { bypass: true } }, "/b": flip },
      wires: [
        { from: { node: "/a", output: 0 }, to: { node: "/b", input: 0 } },
        { from: { node: "/src", output: 0 }, to: { node: "/a", input: 0 } },
      ],
    };
    expect(emissionOrder(graph, types, ["/b"])).toEqual(["/src", "/b"]);
  });

  it("visits inputs in index order and lists a shared source once", () => {
    const graph: Graph = {
      nodes: { "/src": source, "/x": flip, "/y": flip, "/s": stack },
      wires: [
        { from: { node: "/y", output: 0 }, to: { node: "/s", input: 0 } },
        { from: { node: "/x", output: 0 }, to: { node: "/s", input: 1 } },
        { from: { node: "/src", output: 0 }, to: { node: "/x", input: 0 } },
        { from: { node: "/src", output: 0 }, to: { node: "/y", input: 0 } },
      ],
    };
    expect(emissionOrder(graph, types, ["/s"])).toEqual(["/src", "/y", "/x", "/s"]);
  });

  it("visits every multi-input wire, in multi-input order", () => {
    const concat: GraphNode = { type: "ffmpeg::concat::v1", parms: {}, flags: {} };
    const graph: Graph = {
      nodes: { "/a": source, "/b": source, "/c": source, "/cat": concat },
      wires: [
        { from: { node: "/a", output: 0 }, to: { node: "/cat", input: 2 } },
        { from: { node: "/b", output: 0 }, to: { node: "/cat", input: 0 } },
        { from: { node: "/c", output: 0 }, to: { node: "/cat", input: 1 } },
      ],
    };
    expect(emissionOrder(graph, types, ["/cat"])).toEqual(["/b", "/c", "/a", "/cat"]);
  });

  it("lists each result's producers in turn, a shared node once", () => {
    const graph: Graph = {
      nodes: { "/src": source, "/a": flip, "/b": flip },
      wires: [
        { from: { node: "/src", output: 0 }, to: { node: "/a", input: 0 } },
        { from: { node: "/src", output: 0 }, to: { node: "/b", input: 0 } },
      ],
    };
    expect(emissionOrder(graph, types, ["/b", "/a"])).toEqual(["/src", "/b", "/a"]);
  });
});
