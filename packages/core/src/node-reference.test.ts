import { describe, expect, it } from "vitest";
import { labelInitials, nodeReferenceMarkdown } from "./node-reference.js";
import type { NodeType } from "./node-type.js";

const flip: NodeType = {
  type: "demo::hflip::v1",
  label: "Flip Horizontal",
  description: "Mirrors the picture left to right. Nothing else changes.",
  aliases: ["mirror"],
  inputs: [{ accepts: ["video"] }],
  outputs: [{ type: "video" }],
  parms: [],
};

const mix: NodeType = {
  type: "demo::amix::v1",
  inputs: [],
  multiInput: { accepts: ["audio"], min: 1 },
  outputs: [{ type: "audio", label: "Mix" }],
  parms: [
    { name: "gain", label: "Gain", type: "float", default: 1, help: "Level of the sum; 1 | unchanged." },
    { name: "mode", type: "menu", default: "a", menuItems: ["a", "b"], menuLabels: ["Longest", "b"] },
    { name: "note", type: "string", default: "" },
  ],
};

const page = nodeReferenceMarkdown([flip, mix], { title: "Demo nodes", intro: "Two nodes." });

describe("nodeReferenceMarkdown", () => {
  it("opens with the title, the intro and an index of every type", () => {
    expect(page.split("\n").slice(0, 8)).toEqual([
      "# Demo nodes",
      "",
      "Two nodes.",
      "",
      "| Node | Name | Tab | What it does |",
      "|---|---|---|---|",
      "| [Flip Horizontal](#flip-horizontal) | `hflip` | `fh` | Mirrors the picture left to right. |",
      "| [amix](#amix) | `amix` |  |  |",
    ]);
  });

  it("gives each type a section with its reference, how Tab finds it and its description", () => {
    expect(page).toContain("## Flip Horizontal\n\n`demo::hflip::v1` · new nodes are named `hflip1`, `hflip2`, … · Tab finds it by `fh`, `hflip`, `mirror`");
    expect(page).toContain("Mirrors the picture left to right. Nothing else changes.");
    expect(page).toContain("**Inputs:**\n\n- 0: video, required\n\n**Outputs:**\n\n- 0: video\n\n**Parms:** none.");
  });

  it("lists each way Tab finds a type once, without one-letter initials", () => {
    const echo: NodeType = { type: "demo::echo::v1", label: "Echo", aliases: ["echo", "delay"], inputs: [], outputs: [], parms: [] };
    expect(nodeReferenceMarkdown([echo], { title: "t" })).toContain("Tab finds it by `echo`, `delay`");
  });

  it("describes a multi-input, labelled outputs and the parms in a table", () => {
    expect(page).toContain("- 0 on: multi-input, at least 1 of audio, in wire order");
    expect(page).toContain("- 0: Mix, audio");
    expect(page).toContain("| Gain | `gain` | float | `1` | Level of the sum; 1 \\| unchanged. |");
    expect(page).toContain("| mode | `mode` | menu | `a` | One of `a` (Longest), `b`. |");
    expect(page).toContain("| note | `note` | string | (empty) |  |");
  });

  it("lists a button with no default and says what pressing it does", () => {
    const cache: NodeType = {
      type: "demo::cache::v1",
      inputs: [],
      outputs: [],
      parms: [{ name: "save", label: "Save to Cache", type: "button", help: "Stores the incoming geometry." }],
    };
    expect(nodeReferenceMarkdown([cache], { title: "t" })).toContain(
      "| Save to Cache | `save` | button | none | Stores the incoming geometry. A button: pressing it tells the host, which does the work. |",
    );
  });

  it("adds a port's help after its line", () => {
    const wrangle: NodeType = {
      type: "demo::wrangle::v1",
      inputs: [{ accepts: ["geo"], label: "Geometry", help: "What the snippet runs over." }],
      multiInput: { accepts: ["geo"], label: "Extra", help: "Read with `@opinput1_name`." },
      outputs: [{ type: "geo", help: "The geometry | changed." }],
      parms: [],
    };
    const text = nodeReferenceMarkdown([wrangle], { title: "t" });
    expect(text).toContain("- 0: Geometry, geo, required — What the snippet runs over.");
    expect(text).toContain("- 1 on: multi-input, Extra, any number of geo, in wire order — Read with `@opinput1_name`.");
    expect(text).toContain("- 0: geo — The geometry \\| changed.");
  });

  it("shows a default that is an expression as its text, marked as one", () => {
    const scaled: NodeType = {
      type: "demo::scaled::v1",
      inputs: [],
      outputs: [],
      parms: [{ name: "w", type: "int", default: { expr: "(* 2 (ch ../a/w))" } }],
    };
    expect(nodeReferenceMarkdown([scaled], { title: "t" })).toContain("| w | `w` | int | expression `(* 2 (ch ../a/w))` |  |");
  });
});

describe("labelInitials", () => {
  it("takes the first letter of each word", () => {
    expect(labelInitials("Copy to Points")).toBe("ctp");
    expect(labelInitials("Attribute Adjust Tag")).toBe("aat");
    expect(labelInitials("Rotate 90°")).toBe("r9");
  });
});

describe("nodeReferenceMarkdown: tuples and multiparms (ADR 0029)", () => {
  it("lists a tuple with its size and a multiparm's block under its count", () => {
    const text = nodeReferenceMarkdown(
      [
        {
          type: "test::add::v1",
          inputs: [],
          outputs: [],
          parms: [
            { name: "t", label: "Translate", type: "float", size: 3, default: 0, defaults: [0, 1, 0] },
            { name: "points", label: "Number of Points", type: "multi", default: 1, parms: [{ name: "pt#", label: "Point #", type: "float", size: 3, default: 0 }] },
          ],
        },
      ],
      { title: "Test" },
    );
    expect(text).toContain("| Translate | `t` | float×3 | `0`, `1`, `0` |");
    expect(text).toContain("| Number of Points | `points` | multi | 1 | A multiparm");
    expect(text).toContain("| Point # | `pt#` | float×3 | `0` |");
  });
});
