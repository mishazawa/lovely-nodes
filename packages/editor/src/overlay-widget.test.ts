import { describe, expect, it } from "vitest";
import type { Overlay } from "./editor-state.js";
import { keepsOverlayWidget } from "./overlay-widget.js";

const at = { x: 1, y: 2 };
const tab: Overlay = { type: "tab-menu", at };
const menu: Overlay = { type: "node-menu", path: "/a", at };
const name = (path: string): Overlay => ({ type: "text-editor", target: { type: "node-name", path } });
const note = (id: string): Overlay => ({ type: "text-editor", target: { type: "note", id } });

describe("keepsOverlayWidget", () => {
  it("keeps the widget for the same overlay", () => {
    expect(keepsOverlayWidget(tab, { type: "tab-menu", at: { x: 1, y: 2 } })).toBe(true);
    expect(keepsOverlayWidget(menu, { type: "node-menu", path: "/a", at: { ...at } })).toBe(true);
    expect(keepsOverlayWidget(note("n1"), note("n1"))).toBe(true);
  });

  it("keeps a node's name editor re-pointed by a rename, but draws a re-pointed node menu again", () => {
    expect(keepsOverlayWidget(name("/a"), name("/b"))).toBe(true);
    expect(keepsOverlayWidget(menu, { type: "node-menu", path: "/b", at })).toBe(false);
  });

  it("replaces the widget for another overlay", () => {
    expect(keepsOverlayWidget(tab, { type: "tab-menu", at: { x: 5, y: 2 } })).toBe(false);
    expect(keepsOverlayWidget(tab, menu)).toBe(false);
    expect(keepsOverlayWidget(note("n1"), note("n2"))).toBe(false);
    expect(keepsOverlayWidget(note("n1"), { type: "text-editor", target: { type: "box", id: "n1" } })).toBe(false);
    expect(keepsOverlayWidget(name("/a"), note("n1"))).toBe(false);
  });
});
