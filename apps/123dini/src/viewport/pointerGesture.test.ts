import { describe, expect, it } from "vitest";
import { dragBox, gestureFor, isClick, selectModeGestureFor, wheelPixels } from "./pointerGesture.js";

const press = (button: number, keys: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) => ({
  button,
  shiftKey: keys.shiftKey ?? false,
  ctrlKey: keys.ctrlKey ?? false,
  metaKey: keys.metaKey ?? false,
  altKey: keys.altKey ?? false,
});

describe("gestures", () => {
  it("maps buttons and modifiers in view mode", () => {
    expect(gestureFor(press(0))).toBe("tumble");
    expect(gestureFor(press(1))).toBe("pan");
    expect(gestureFor(press(2))).toBe("dolly");
    expect(gestureFor(press(0, { shiftKey: true }))).toBe("pan");
    expect(gestureFor(press(0, { metaKey: true }))).toBe("dolly");
    expect(gestureFor(press(3))).toBeUndefined();
  });

  it("picks with the left button in select mode, Alt tumbles", () => {
    expect(selectModeGestureFor(press(0))).toBe("select");
    expect(selectModeGestureFor(press(0, { altKey: true }))).toBe("tumble");
    expect(selectModeGestureFor(press(1))).toBe("pan");
  });
});

describe("isClick and dragBox", () => {
  it("counts a press that moved under 4 pixels as a click", () => {
    expect(isClick(10, 10, 12, 12)).toBe(true);
    expect(isClick(10, 10, 14, 10)).toBe(false);
  });

  it("draws the box from either corner, hidden while it is a click", () => {
    expect(dragBox(30, 40, 10, 50)).toEqual({ hidden: false, left: 10, top: 40, width: 20, height: 10 });
    expect(dragBox(10, 10, 11, 11).hidden).toBe(true);
  });
});

describe("wheelPixels", () => {
  it("takes pixels as they are and lines and pages as fixed amounts", () => {
    expect(wheelPixels(3, 0)).toBe(3);
    expect(wheelPixels(3, 1)).toBe(48);
    expect(wheelPixels(-1, 2)).toBe(-400);
  });
});
