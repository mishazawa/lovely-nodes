import { createRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { NodeTool } from "./node-tool.js";
import { NO_TAB_FILTER, type TabMenuFilter } from "./tab-filter.js";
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
    expect(tabMenuItems(types, "  ")[0]).toEqual({ kind: "type", nodeType: "ffmpeg::hflip::v1", label: "hflip", name: "hflip" });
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

const labelled = createRegistry([
  { type: "ffmpeg::hflip::v1", label: "Flip Horizontal", aliases: ["mirror"], inputs: [], outputs: [], parms: [] },
  { type: "ffmpeg::vflip::v1", label: "Flip Vertical", inputs: [], outputs: [], parms: [] },
  { type: "sop::copytopoints::v1", label: "Copy to Points", inputs: [], outputs: [], parms: [] },
  { type: "sop::attribadjusttag::v1", label: "Attribute Adjust Tag", inputs: [], outputs: [], parms: [] },
  { type: "sop::attribwrangle::v1", label: "Attribute Wrangle", inputs: [], outputs: [], parms: [] },
  { type: "ffmpeg::amix::v1", label: "Audio Mix", inputs: [], outputs: [], parms: [] },
]);

function labelledLabels(query: string): string[] {
  return tabMenuItems(labelled, query).map((item) => item.label);
}

describe("tabMenuItems with type labels", () => {
  it("shows the label and keeps the short type name beside it", () => {
    expect(tabMenuItems(labelled, "flip h")[0]).toEqual({ kind: "type", nodeType: "ffmpeg::hflip::v1", label: "Flip Horizontal", name: "hflip" });
  });

  it("lists by label for an empty query", () => {
    expect(labelledLabels("")).toEqual([
      "Attribute Adjust Tag",
      "Attribute Wrangle",
      "Audio Mix",
      "Copy to Points",
      "Flip Horizontal",
      "Flip Vertical",
    ]);
  });

  it("finds a type by the initials of its label's words", () => {
    expect(labelledLabels("ctp")[0]).toBe("Copy to Points");
    expect(labelledLabels("aat")[0]).toBe("Attribute Adjust Tag");
    expect(labelledLabels("fh")[0]).toBe("Flip Horizontal");
    expect(labelledLabels("am")[0]).toBe("Audio Mix");
  });

  it("finds a type by the starts of its label's words, in order", () => {
    expect(labelledLabels("attr wr")).toEqual(["Attribute Wrangle"]);
    expect(labelledLabels("awra")[0]).toBe("Attribute Wrangle");
    expect(labelledLabels("copy po")).toEqual(["Copy to Points"]);
  });

  it("still finds a type by its short name", () => {
    expect(labelledLabels("hflip")[0]).toBe("Flip Horizontal");
    expect(labelledLabels("amix")[0]).toBe("Audio Mix");
  });

  it("finds a type by an alias", () => {
    expect(labelledLabels("mirr")).toEqual(["Flip Horizontal"]);
  });

  it("ranks a name start above initials, and initials above a mere in-order match", () => {
    expect(labelledLabels("a")).toEqual(["Attribute Adjust Tag", "Attribute Wrangle", "Audio Mix", "Flip Horizontal", "Flip Vertical"]);
    expect(labelledLabels("fv")[0]).toBe("Flip Vertical");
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

const forLoop: NodeTool = {
  name: "forloop",
  label: "For Loop",
  aliases: ["repeat"],
  fragment: { graph: { nodes: {}, wires: [] }, positions: {} },
};

function withTools(query: string, filter: TabMenuFilter = { outputType: null, showAll: false }): string[] {
  return tabMenuItems(labelled, query, filter, [forLoop]).map((item) => item.label);
}

describe("tabMenuItems with node tools (ADR 0030)", () => {
  it("lists tools among the types, by label", () => {
    expect(withTools("").slice(3)).toEqual(["Copy to Points", "Flip Horizontal", "Flip Vertical", "For Loop"]);
    expect(tabMenuItems(labelled, "for", NO_TAB_FILTER, [forLoop])[0]).toEqual({ kind: "tool", tool: forLoop, label: "For Loop", name: "forloop" });
  });

  it("searches a tool's label, name and aliases with the same ranking as types", () => {
    expect(withTools("fl")).toEqual(["Flip Horizontal", "Flip Vertical", "For Loop"]);
    expect(withTools("repeat")).toEqual(["For Loop"]);
    expect(withTools("forl")[0]).toBe("For Loop");
    expect(withTools("flo")[0]).toBe("For Loop"); // word starts f·lo, before the fuzzy Flip Horizontal
  });

  it("offers tools only when the port filter is off, never into a selected wire", () => {
    expect(withTools("repeat", { outputType: "video", showAll: false })).toEqual([]);
    expect(withTools("repeat", { outputType: "video", showAll: true })).toEqual(["For Loop"]);
    expect(withTools("repeat", { outputType: null, showAll: false, through: true })).toEqual([]);
  });
});
