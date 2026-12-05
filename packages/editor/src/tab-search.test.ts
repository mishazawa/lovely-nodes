import { createRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { stepHighlight, tabMenuItems } from "./tab-search.js";

const types = createRegistry(
  ["ffmpeg::hflip::v1", "ffmpeg::vflip::v1", "ffmpeg::transpose::v1", "ffmpeg::testsrc::v1", "ffmpeg::output::v1"].map(
    (type) => ({ type, inputs: [], outputs: [], parms: [] }),
  ),
);

function labels(query: string): string[] {
  return tabMenuItems(types, query).map((item) => item.label);
}

describe("tabMenuItems", () => {
  it("lists every type by short name for an empty query", () => {
    expect(labels("")).toEqual(["hflip", "output", "testsrc", "transpose", "vflip"]);
    expect(tabMenuItems(types, "  ")[0]).toEqual({ nodeType: "ffmpeg::hflip::v1", label: "hflip" });
  });

  it("ranks names starting with the query first, then names containing it", () => {
    expect(labels("t")).toEqual(["testsrc", "transpose", "output"]);
    expect(labels("flip")).toEqual(["hflip", "vflip"]);
  });

  it("ignores case", () => {
    expect(labels("HFL")).toEqual(["hflip"]);
  });

  it("matches characters in order (fuzzy)", () => {
    expect(labels("tps")).toEqual(["transpose"]);
    expect(labels("hfp")).toEqual(["hflip"]);
  });

  it("matches the full type reference", () => {
    expect(labels("ffmpeg::v")[0]).toBe("vflip");
    expect(labels("::transpose::")).toEqual(["transpose"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(labels("zzz")).toEqual([]);
  });
});

describe("stepHighlight", () => {
  it("moves inside the list and stays at its ends", () => {
    expect(stepHighlight(0, 1, 3)).toBe(1);
    expect(stepHighlight(2, 1, 3)).toBe(2);
    expect(stepHighlight(0, -1, 3)).toBe(0);
    expect(stepHighlight(0, 1, 0)).toBe(-1);
  });
});
