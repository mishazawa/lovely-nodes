import { emptyGraph, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { recomputeNow, type Computed } from "./recompute.js";

const before: Graph = emptyGraph();
const during: Graph = { ...emptyGraph() };
const last: Computed = { graph: before, network: "/" };

describe("recomputeNow", () => {
  it("live: recomputes every new graph, during a drag too", () => {
    expect(recomputeNow("live", { graph: during, network: "/", gestureRuns: true }, last)).toBe(true);
    expect(recomputeNow("live", { graph: during, network: "/", gestureRuns: false }, last)).toBe(true);
  });

  it("live and release: nothing when the graph and network are the ones last computed", () => {
    for (const mode of ["live", "release"] as const) {
      expect(recomputeNow(mode, { graph: before, network: "/", gestureRuns: false }, last)).toBe(false);
      expect(recomputeNow(mode, { graph: before, network: "/", gestureRuns: true }, last)).toBe(false);
    }
  });

  it("release: waits while a gesture runs, then recomputes on the committed notification", () => {
    expect(recomputeNow("release", { graph: during, network: "/", gestureRuns: true }, last)).toBe(false);
    expect(recomputeNow("release", { graph: during, network: "/", gestureRuns: false }, last)).toBe(true);
  });

  it("release: a gesture that ends without changing the graph (a node move) recomputes nothing", () => {
    expect(recomputeNow("release", { graph: before, network: "/", gestureRuns: false }, last)).toBe(false);
  });

  it("both: another current network recomputes", () => {
    expect(recomputeNow("live", { graph: before, network: "/net", gestureRuns: false }, last)).toBe(true);
    expect(recomputeNow("release", { graph: before, network: "/net", gestureRuns: false }, last)).toBe(true);
    expect(recomputeNow("release", { graph: before, network: "/net", gestureRuns: true }, last)).toBe(false);
  });
});
