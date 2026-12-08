import { describe, expect, it } from "vitest";
import { hudText, keyAction, type KeyState } from "./viewportKeys.js";

const plain = (key: string) => ({ key, ctrlKey: false, metaKey: false, altKey: false });
const VIEW: KeyState = { spaceHeld: false, selector: undefined, selection: { type: "primitive", elements: [] } };
const PICKED: KeyState = { ...VIEW, selection: { type: "primitive", elements: [1, 2] } };

describe("keyAction", () => {
  it("leaves keys with Ctrl, Cmd or Alt to the browser", () => {
    expect(keyAction({ ...plain("f"), ctrlKey: true }, VIEW)).toBeUndefined();
    expect(keyAction({ ...plain("s"), metaKey: true }, VIEW)).toBeUndefined();
    expect(keyAction({ ...plain("g"), altKey: true }, VIEW)).toBeUndefined();
  });

  it("maps the view keys, either case", () => {
    expect(keyAction(plain("f"), VIEW)).toEqual({ type: "frameSelection" });
    expect(keyAction(plain("H"), VIEW)).toEqual({ type: "home" });
    expect(keyAction(plain("o"), VIEW)).toEqual({ type: "toggleProjection" });
    expect(keyAction(plain("w"), VIEW)).toEqual({ type: "cycleShading" });
    expect(keyAction(plain("u"), VIEW)).toEqual({ type: "toggleUvView" });
    expect(keyAction(plain("s"), VIEW)).toEqual({ type: "selectMode", on: true });
    expect(keyAction(plain("Escape"), VIEW)).toEqual({ type: "selectMode", on: false });
    expect(keyAction(plain("x"), VIEW)).toBeUndefined();
  });

  it("holds Space, and Space + digit looks along an axis or goes back", () => {
    expect(keyAction(plain(" "), VIEW)).toEqual({ type: "holdSpace" });
    const space = { ...VIEW, spaceHeld: true };
    expect(keyAction(plain("2"), space)).toEqual({ type: "lookAlong", axis: "+y" });
    expect(keyAction(plain("3"), space)).toEqual({ type: "lookAlong", axis: "+z" });
    expect(keyAction(plain("4"), space)).toEqual({ type: "lookAlong", axis: "+x" });
    expect(keyAction(plain("1"), space)).toEqual({ type: "freeView" });
    expect(keyAction(plain("1"), VIEW)).toBeUndefined();
  });

  it("switches the class picked with 2, 3, 4", () => {
    expect(keyAction(plain("2"), VIEW)).toEqual({ type: "pickClass", component: "point" });
    expect(keyAction(plain("3"), VIEW)).toEqual({ type: "pickClass", component: "edge" });
    expect(keyAction(plain("4"), VIEW)).toEqual({ type: "pickClass", component: "primitive" });
  });

  it("asks for a selector on Enter, and ends the one on with Enter or Esc", () => {
    expect(keyAction(plain("Enter"), VIEW)).toEqual({ type: "askSelector" });
    const selecting: KeyState = { ...VIEW, selector: ["point"] };
    expect(keyAction(plain("Enter"), selecting)).toEqual({ type: "endSelector", accepted: true });
    expect(keyAction(plain("Escape"), selecting)).toEqual({ type: "endSelector", accepted: false });
  });

  it("keeps a selector to its classes and sends no commands while it is on", () => {
    const selecting: KeyState = { ...PICKED, selector: ["point"] };
    expect(keyAction(plain("2"), selecting)).toEqual({ type: "pickClass", component: "point" });
    expect(keyAction(plain("4"), selecting)).toEqual({ type: "none" });
    expect(keyAction(plain("g"), selecting)).toBeUndefined();
    expect(keyAction(plain("Delete"), selecting)).toBeUndefined();
  });

  it("sends G always, Delete and Backspace only with picks, and never Delete for edges", () => {
    expect(keyAction(plain("g"), VIEW)).toEqual({ type: "command", command: "group" });
    expect(keyAction(plain("Delete"), VIEW)).toBeUndefined();
    expect(keyAction(plain("Delete"), PICKED)).toEqual({ type: "command", command: "delete" });
    expect(keyAction(plain("Backspace"), PICKED)).toEqual({ type: "command", command: "delete" });
    const edges: KeyState = { ...VIEW, selection: { type: "edge", elements: [0] } };
    expect(keyAction(plain("Delete"), edges)).toBeUndefined();
    expect(keyAction(plain("g"), edges)).toEqual({ type: "command", command: "group" });
  });
});

describe("hudText", () => {
  it("says the keys in view mode", () => {
    expect(hudText({ type: "point", elements: [] }, false, undefined)).toBe("S to select");
    expect(hudText({ type: "point", elements: [3] }, false, undefined)).toBe("1 points selected · S select · Del blast · G group");
    expect(hudText({ type: "edge", elements: [3, 4] }, false, undefined)).toBe("2 edges selected · S select · G group");
  });

  it("says the mode and the class in select mode", () => {
    expect(hudText({ type: "primitive", elements: [] }, true, undefined)).toBe(
      "Select primitives · 0 selected · 2 points · 3 edges · 4 primitives · Alt+drag tumbles · Del blast · G group · Esc view",
    );
  });

  it("says the selector's prompt and the classes it switches between", () => {
    expect(hudText({ type: "point", elements: [1] }, true, { prompt: "Group", types: ["point"] })).toBe("Group: select points · 1 selected · Enter accept · Esc cancel");
    expect(hudText({ type: "point", elements: [] }, true, { prompt: "Blast", types: ["point", "primitive"] })).toBe(
      "Blast: select points · 0 selected · 2 points · 4 primitives · Enter accept · Esc cancel",
    );
  });
});
