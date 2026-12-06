import type { GraphNode, ParmValue } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { D4_IDENTITY, d4Of, encodeD4, foldD4, multiplyD4, type D4, type TransposeDir } from "./d4.js";

const node = (type: string, parms: Readonly<Record<string, ParmValue>> = {}, bypass = false): GraphNode => ({
  type,
  parms,
  flags: bypass ? { bypass: true } : {},
});
const hflip = (bypass = false): GraphNode => node("ffmpeg::hflip::v1", {}, bypass);
const vflip = (): GraphNode => node("ffmpeg::vflip::v1");
const transpose = (dir: string, extra: Readonly<Record<string, ParmValue>> = {}): GraphNode => node("ffmpeg::transpose::v1", { dir, ...extra });

const DIRS: readonly TransposeDir[] = ["cclock_flip", "clock", "cclock", "clock_flip"];

/** The 8 states with the filters #59 settled for each. */
const TABLE: readonly (readonly [D4, string])[] = [
  [[1, 0, 0, 1], ""],
  [[-1, 0, 0, 1], "hflip"],
  [[1, 0, 0, -1], "vflip"],
  [[-1, 0, 0, -1], "hflip,vflip"],
  [[0, 1, 1, 0], "transpose=cclock_flip"],
  [[0, -1, 1, 0], "transpose=clock"],
  [[0, 1, -1, 0], "transpose=cclock"],
  [[0, -1, -1, 0], "transpose=clock_flip"],
];

/** `hflip`, `transpose=clock`: the filters a node list stands for. */
function filters(nodes: readonly GraphNode[]): string {
  return nodes.map((n) => (n.type === "ffmpeg::transpose::v1" ? `transpose=${String(n.parms["dir"])}` : n.type.split("::")[1])).join(",");
}

describe("d4Of", () => {
  it("gives each filter its matrix (x right, y down)", () => {
    expect(d4Of(hflip())).toEqual([-1, 0, 0, 1]);
    expect(d4Of(vflip())).toEqual([1, 0, 0, -1]);
    expect(d4Of(transpose("cclock_flip"))).toEqual([0, 1, 1, 0]);
    expect(d4Of(transpose("clock"))).toEqual([0, -1, 1, 0]);
    expect(d4Of(transpose("cclock"))).toEqual([0, 1, -1, 0]);
    expect(d4Of(transpose("clock_flip"))).toEqual([0, -1, -1, 0]);
  });

  it("makes a bypassed transform the identity", () => {
    expect(d4Of(hflip(true))).toEqual(D4_IDENTITY);
    expect(d4Of(node("ffmpeg::transpose::v1", { dir: "clock", passthrough: "portrait" }, true))).toEqual(D4_IDENTITY);
  });

  it("gives no state to transpose with passthrough, an unknown direction, or any other node", () => {
    expect(d4Of(transpose("clock", { passthrough: "landscape" }))).toBeUndefined();
    expect(d4Of(transpose("clock", { passthrough: "none" }))).toEqual([0, -1, 1, 0]);
    expect(d4Of(transpose("1"))).toBeUndefined();
    expect(d4Of(node("ffmpeg::transpose::v1", { dir: 1 }))).toBeUndefined();
    expect(d4Of(node("ffmpeg::scale::v1", { w: "160", h: "-2" }))).toBeUndefined();
    expect(d4Of(node("ffmpeg::crop::v1"))).toBeUndefined();
    expect(d4Of(node("ffmpeg::scale::v1", {}, true))).toBeUndefined();
  });
});

describe("multiplyD4 and foldD4", () => {
  it("applies the first argument after the second", () => {
    // transpose=clock, then hflip: the main-diagonal transpose.
    expect(multiplyD4([-1, 0, 0, 1], [0, -1, 1, 0])).toEqual([0, 1, 1, 0]);
  });

  it("folds a chain in order, a bypassed node as the identity", () => {
    expect(foldD4([])).toEqual(D4_IDENTITY);
    // Known identities from ARCHITECTURE: transpose=1,hflip,transpose=1 ≡ hflip; transpose=1,hflip,transpose=2 ≡ vflip.
    expect(foldD4([transpose("clock"), hflip(), transpose("clock")])).toEqual([-1, 0, 0, 1]);
    expect(foldD4([transpose("clock"), hflip(), transpose("cclock")])).toEqual([1, 0, 0, -1]);
    expect(foldD4([transpose("clock"), hflip(true), transpose("cclock")])).toEqual(D4_IDENTITY);
  });

  it("has no state for a chain with a barrier in it", () => {
    expect(foldD4([hflip(), transpose("clock", { passthrough: "portrait" }), hflip()])).toBeUndefined();
  });
});

describe("encodeD4", () => {
  it.each(TABLE)("encodes %j as '%s'", (state, expected) => {
    const encoded = encodeD4(state);
    expect(encoded === undefined ? undefined : filters(encoded)).toBe(expected);
  });

  it("round-trips: the filters it emits fold back to the state", () => {
    for (const [state] of TABLE) {
      expect(foldD4(encodeD4(state) ?? [])).toEqual(state);
    }
  });

  it("emits symbolic directions and never passthrough", () => {
    for (const [state] of TABLE) {
      for (const emitted of encodeD4(state) ?? []) {
        expect(emitted.flags).toEqual({});
        if (emitted.type === "ffmpeg::transpose::v1") expect(Object.keys(emitted.parms)).toEqual(["dir"]);
      }
    }
    expect(DIRS.map((dir) => filters(encodeD4(d4Of(transpose(dir)) ?? D4_IDENTITY) ?? []))).toEqual(DIRS.map((dir) => `transpose=${dir}`));
  });

  it("is closed: every product of two states is one of the 8", () => {
    for (const [first] of TABLE) {
      for (const [second] of TABLE) expect(encodeD4(multiplyD4(second, first))).toBeDefined();
    }
  });

  it("rejects a matrix outside D4", () => {
    expect(encodeD4([2, 0, 0, 1])).toBeUndefined();
  });
});
