import { describe, expect, it } from "vitest";
import { NO_ROW_PICKS, clickRow, keepRows } from "./rowPicks.js";

const plain = { shift: false, toggle: false };
const shift = { shift: true, toggle: false };
const toggle = { shift: false, toggle: true };

describe("spreadsheet row picks", () => {
  it("picks one row on a click", () => {
    expect(clickRow(NO_ROW_PICKS, 4, plain)).toEqual({ rows: [4], anchor: 4 });
    expect(clickRow({ rows: [1, 2, 3], anchor: 1 }, 7, plain)).toEqual({ rows: [7], anchor: 7 });
  });

  it("picks the range from the last click on Shift+click, either way", () => {
    const first = clickRow(NO_ROW_PICKS, 5, plain);
    expect(clickRow(first, 2, shift)).toEqual({ rows: [2, 3, 4, 5], anchor: 5 });
    expect(clickRow(clickRow(first, 2, shift), 7, shift)).toEqual({ rows: [5, 6, 7], anchor: 5 });
    // With no click before, Shift+click picks the one row.
    expect(clickRow(NO_ROW_PICKS, 3, shift)).toEqual({ rows: [3], anchor: 3 });
  });

  it("adds or removes a row on Ctrl/Cmd+click, and adds a range with both", () => {
    const picks = clickRow(clickRow(NO_ROW_PICKS, 5, plain), 1, toggle);
    expect(picks).toEqual({ rows: [1, 5], anchor: 1 });
    expect(clickRow(picks, 5, toggle)).toEqual({ rows: [1], anchor: 5 });
    expect(clickRow(picks, 3, { shift: true, toggle: true })).toEqual({ rows: [1, 2, 3, 5], anchor: 1 });
  });

  it("drops rows past the end", () => {
    const picks = { rows: [1, 8, 9], anchor: 9 };
    expect(keepRows(picks, 20)).toBe(picks);
    expect(keepRows(picks, 5)).toEqual({ rows: [1], anchor: undefined });
  });
});
