import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { unsupportedExpressions } from "./unsupported-expressions.js";

describe("unsupportedExpressions", () => {
  it("reports every parm holding an expression, by node path then parm name", () => {
    const graph: Graph = {
      nodes: {
        "/b": { type: "ffmpeg::scale::v1", parms: { w: { expr: "iw" }, h: "-2" }, flags: {} },
        "/a": { type: "ffmpeg::crop::v1", parms: { y: { expr: "" }, x: { expr: "(ch ../b/w)" } }, flags: {} },
      },
      wires: [],
    };
    expect(unsupportedExpressions(graph)).toEqual([
      { type: "expression-unsupported", path: "/a", parm: "x" },
      { type: "expression-unsupported", path: "/a", parm: "y" },
      { type: "expression-unsupported", path: "/b", parm: "w" },
    ]);
  });

  it("reports nothing for plain values", () => {
    const graph: Graph = { nodes: { "/a": { type: "ffmpeg::scale::v1", parms: { w: "(ch x)", h: 2 }, flags: {} } }, wires: [] };
    expect(unsupportedExpressions(graph)).toEqual([]);
  });
});
