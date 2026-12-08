import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, MIN_PANE, MIN_PARMS_WIDTH, dragParmsWidth, dragShare, readPaneLayout } from "./paneLayout.js";

describe("pane layout", () => {
  it("moves a split by the dragged share of the size", () => {
    expect(dragShare(0.5, 100, 1000)).toBeCloseTo(0.6);
    expect(dragShare(0.5, -250, 1000)).toBeCloseTo(0.25);
  });

  it("keeps both panes at least the smallest pane", () => {
    expect(dragShare(0.5, 2000, 1000)).toBeCloseTo(1 - MIN_PANE / 1000);
    expect(dragShare(0.5, -2000, 1000)).toBeCloseTo(MIN_PANE / 1000);
    // Too small for two: halves.
    expect(dragShare(0.3, 50, 100)).toBeCloseTo(0.5);
    expect(dragShare(0.4, 10, 0)).toBe(0.4);
  });

  it("widens the Parameter panel when its left edge moves left, within its room", () => {
    expect(dragParmsWidth(340, -60, 800)).toBe(400);
    expect(dragParmsWidth(340, 500, 800)).toBe(MIN_PARMS_WIDTH);
    expect(dragParmsWidth(340, -900, 800)).toBe(800);
  });

  it("reads a stored layout, taking the default for what is missing or wrong", () => {
    expect(readPaneLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(readPaneLayout("not json")).toEqual(DEFAULT_LAYOUT);
    expect(readPaneLayout("[1]")).toEqual(DEFAULT_LAYOUT);
    expect(readPaneLayout(JSON.stringify({ left: 0.6, viewport: 0.7, parmsWidth: 400, parmsOpen: false }))).toEqual({ left: 0.6, viewport: 0.7, parmsWidth: 400, parmsOpen: false });
    expect(readPaneLayout(JSON.stringify({ left: 2, viewport: "x", parmsWidth: 10, parmsOpen: 1 }))).toEqual(DEFAULT_LAYOUT);
  });
});
