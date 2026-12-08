import { describe, expect, it } from "vitest";
import { paletteStep } from "./swatch-palette.js";
import {
  NODE_COLOURS,
  appearanceChange,
  changedAppearances,
  fitAppearances,
  followAppearanceEvents,
  overlayAppearances,
  putBackAppearances,
  sharedColour,
  sharedShape,
  withColour,
  withShape,
} from "./node-appearance.js";
import { graphOf, node } from "./test/fixtures.js";

const RED = "#7a3b3b";
const BLUE = "#35587f";

describe("node appearances (ADR 0033)", () => {
  it("ships twelve distinct colours", () => {
    expect(NODE_COLOURS).toHaveLength(12);
    expect(new Set(NODE_COLOURS).size).toBe(12);
  });

  it("withColour sets or clears the colour of the given nodes, and returns the same object when nothing changes", () => {
    const set = withColour({}, ["/a", "/b"], RED);
    expect(set).toEqual({ "/a": { colour: RED }, "/b": { colour: RED } });
    expect(withColour(set, ["/a"], RED)).toBe(set);
    expect(withColour(set, ["/a"], null)).toEqual({ "/b": { colour: RED } });
    const none = {};
    expect(withColour(none, ["/a"], null)).toBe(none);
  });

  it("follows renames (a subtree too) and drops deleted nodes", () => {
    const before = { "/net": { colour: RED }, "/net/a": { colour: BLUE }, "/b": { colour: RED } };
    const renamed = followAppearanceEvents(before, [
      { type: "node:renamed", renames: [{ from: "/net", to: "/sub" }, { from: "/net/a", to: "/sub/a" }] },
    ]);
    expect(renamed).toEqual({ "/sub": { colour: RED }, "/sub/a": { colour: BLUE }, "/b": { colour: RED } });
    expect(followAppearanceEvents(renamed, [{ type: "node:deleted", path: "/b" }])).toEqual({ "/sub": { colour: RED }, "/sub/a": { colour: BLUE } });
    expect(followAppearanceEvents(before, [{ type: "node:deleted", path: "/gone" }])).toBe(before);
  });

  it("fits to a graph, dropping entries of missing nodes", () => {
    const graph = graphOf({ "/a": node("source") });
    const appearances = { "/a": { colour: RED } };
    expect(fitAppearances(appearances, graph)).toBe(appearances);
    expect(fitAppearances({ ...appearances, "/b": { colour: BLUE } }, graph)).toEqual(appearances);
  });

  it("records a change by path and puts either side back, only for nodes the graph has", () => {
    const before = { "/a": { colour: RED } };
    const after = { "/b": { colour: BLUE } };
    const paths = changedAppearances(before, after);
    expect(paths).toEqual(["/a", "/b"]);
    const change = appearanceChange(before, after, paths);
    expect(change).toEqual({ before: { "/a": { colour: RED }, "/b": null }, after: { "/a": null, "/b": { colour: BLUE } } });
    const graph = graphOf({ "/a": node("source"), "/b": node("source") });
    expect(putBackAppearances(after, change!.before, graph)).toEqual(before);
    expect(putBackAppearances(before, change!.after, graphOf({ "/a": node("source") }))).toEqual({});
    expect(appearanceChange(before, after, [])).toBeNull();
  });

  it("lays a step's changes over the followed appearances", () => {
    const before = { "/a": { colour: RED } };
    const stepped = { "/a": { colour: BLUE } };
    const followed = { "/a": { colour: RED }, "/c": { colour: RED } };
    expect(overlayAppearances(followed, before, before)).toBe(followed);
    expect(overlayAppearances(followed, before, stepped)).toEqual({ "/a": { colour: BLUE }, "/c": { colour: RED } });
  });

  it("finds the colour every given node shares, or null", () => {
    const appearances = { "/a": { colour: RED }, "/b": { colour: RED }, "/c": { colour: BLUE } };
    expect(sharedColour(appearances, ["/a", "/b"])).toBe(RED);
    expect(sharedColour(appearances, ["/a", "/c"])).toBeNull();
    expect(sharedColour(appearances, ["/a", "/d"])).toBeNull();
    expect(sharedColour(appearances, [])).toBeNull();
  });
});

describe("node shapes in appearances (ADR 0034)", () => {
  it("withShape sets or clears the shape and keeps the colour; withColour keeps the shape", () => {
    const coloured = withColour({}, ["/a"], RED);
    const shaped = withShape(coloured, ["/a", "/b"], "pill");
    expect(shaped).toEqual({ "/a": { colour: RED, shape: "pill" }, "/b": { shape: "pill" } });
    expect(withShape(shaped, ["/a"], "pill")).toBe(shaped);
    expect(withColour(shaped, ["/a"], null)).toEqual({ "/a": { shape: "pill" }, "/b": { shape: "pill" } });
    expect(withShape(shaped, ["/a", "/b"], null)).toEqual({ "/a": { colour: RED } });
  });

  it("sharedShape is the shape all the nodes have of their own, else null", () => {
    const appearances = { "/a": { shape: "hexagon" as const }, "/b": { shape: "hexagon" as const, colour: RED }, "/c": { shape: "pill" as const }, "/d": { colour: RED } };
    expect(sharedShape(appearances, ["/a", "/b"])).toBe("hexagon");
    expect(sharedShape(appearances, ["/a", "/c"])).toBeNull();
    expect(sharedShape(appearances, ["/a", "/d"])).toBeNull();
    expect(sharedShape(appearances, [])).toBeNull();
  });
});

describe("paletteStep", () => {
  it("takes the number of columns: a single row of five moves only sideways", () => {
    expect(paletteStep(0, "ArrowDown", 5, 5)).toBe(1);
    expect(paletteStep(4, "ArrowRight", 5, 5)).toBe(5);
    expect(paletteStep(5, "ArrowRight", 5, 5)).toBe(5);
    expect(paletteStep(3, "ArrowDown", 5, 5)).toBe(3);
    expect(paletteStep(3, "ArrowUp", 5, 5)).toBe(0);
  });

  it("moves over a Default row above a grid of six columns, stopping at the edges", () => {
    expect(paletteStep(0, "ArrowDown", 12)).toBe(1);
    expect(paletteStep(0, "ArrowUp", 12)).toBe(0);
    expect(paletteStep(1, "ArrowUp", 12)).toBe(0);
    expect(paletteStep(1, "ArrowLeft", 12)).toBe(1);
    expect(paletteStep(1, "ArrowRight", 12)).toBe(2);
    expect(paletteStep(6, "ArrowRight", 12)).toBe(6);
    expect(paletteStep(2, "ArrowDown", 12)).toBe(8);
    expect(paletteStep(8, "ArrowUp", 12)).toBe(2);
    expect(paletteStep(8, "ArrowDown", 12)).toBe(8);
    expect(paletteStep(3, "ArrowDown", 8)).toBe(3);
    expect(paletteStep(8, "ArrowRight", 8)).toBe(8);
  });
});
