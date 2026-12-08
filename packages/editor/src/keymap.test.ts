import { describe, expect, it } from "vitest";
import { comboLabel, keyLabel, matchKey, parseCombo, platformOf, releasesHold, resolveKeymap, type KeyPress } from "./keymap.js";

function press(key: string, modifiers: Partial<Omit<KeyPress, "key">> = {}): KeyPress {
  return { key, meta: false, ctrl: false, shift: false, ...modifiers };
}

const mac = resolveKeymap({}, "mac");
const other = resolveKeymap({}, "other");

describe("parseCombo", () => {
  it("reads modifiers and a key, case-insensitively", () => {
    expect(parseCombo("Shift+C", "mac")).toEqual({ key: "c", shift: true, alt: false, ctrl: false, meta: false });
    expect(parseCombo("ctrl + alt + delete", "mac")).toEqual({ key: "delete", shift: false, alt: true, ctrl: true, meta: false });
    expect(parseCombo("Cmd+Option+K", "other")).toEqual({ key: "k", shift: false, alt: true, ctrl: false, meta: true });
  });

  it("resolves key aliases", () => {
    expect(parseCombo("Esc", "mac")?.key).toBe("escape");
    expect(parseCombo("Space", "mac")?.key).toBe(" ");
    expect(parseCombo("Del", "mac")?.key).toBe("delete");
    expect(parseCombo("Up", "mac")?.key).toBe("arrowup");
  });

  it("reads the plus key itself", () => {
    expect(parseCombo("Mod++", "other")).toEqual({ key: "+", shift: false, alt: false, ctrl: true, meta: false });
    expect(parseCombo("+", "other")?.key).toBe("+");
  });

  it("is null without a key or with an unknown modifier", () => {
    expect(parseCombo("", "mac")).toBeNull();
    expect(parseCombo("Shift+", "mac")).toBeNull();
    expect(parseCombo("Hyper+Z", "mac")).toBeNull();
    expect(parseCombo("A+B", "mac")).toBeNull();
  });

  it("makes Mod Cmd on macOS and Ctrl elsewhere", () => {
    expect(parseCombo("Mod+Z", "mac")).toEqual({ key: "z", shift: false, alt: false, ctrl: false, meta: true });
    expect(parseCombo("Mod+Z", "other")).toEqual({ key: "z", shift: false, alt: false, ctrl: true, meta: false });
  });
});

describe("platformOf", () => {
  it("tells macOS and iOS from the rest", () => {
    expect(platformOf("MacIntel")).toBe("mac");
    expect(platformOf("iPad")).toBe("mac");
    expect(platformOf("Win32")).toBe("other");
    expect(platformOf("Linux x86_64")).toBe("other");
  });
});

describe("matchKey", () => {
  it("maps the defaults", () => {
    expect(matchKey(press("z", { meta: true }), mac)).toBe("undo");
    expect(matchKey(press("Z", { meta: true, shift: true }), mac)).toBe("redo");
    expect(matchKey(press("Delete"), mac)).toBe("delete");
    expect(matchKey(press("Backspace"), mac)).toBe("delete");
    expect(matchKey(press("Tab"), mac)).toBe("tabMenu");
    expect(matchKey(press("h"), mac)).toBe("frame");
    expect(matchKey(press("O", { shift: true }), mac)).toBe("networkBox");
    expect(matchKey(press("l"), mac)).toBe("layout");
    expect(matchKey(press("y"), mac)).toBe("knife");
    expect(matchKey(press("j"), mac)).toBe("wireStroke");
    expect(matchKey(press("Escape"), mac)).toBe("cancel");
  });

  it("uses Cmd for Mod on macOS and Ctrl elsewhere", () => {
    expect(matchKey(press("z", { meta: true }), mac)).toBe("undo");
    expect(matchKey(press("z", { ctrl: true }), mac)).toBeNull();
    expect(matchKey(press("z", { ctrl: true }), other)).toBe("undo");
    expect(matchKey(press("z", { meta: true }), other)).toBeNull();
  });

  it("needs exactly the combo's modifiers", () => {
    expect(matchKey(press("h", { alt: true }), mac)).toBeNull();
    expect(matchKey(press("c"), mac)).toBe("colour");
    expect(matchKey(press("Z", { shift: true }), mac)).toBe("shape");
    expect(matchKey(press("Z", { meta: true, shift: true }), mac)).toBe("redo");
    expect(matchKey(press("c", { alt: true }), mac)).toBeNull();
    expect(matchKey(press("C", { shift: true, meta: true }), mac)).toBeNull();
    expect(matchKey(press("Tab", { shift: true }), mac)).toBeNull();
  });

  it("falls back to the physical key for another layout's letters and Alt symbols", () => {
    // H on a Russian layout.
    expect(matchKey(press("р", { code: "KeyH" }), mac)).toBe("frame");
    // Option+Y on macOS types a symbol.
    const altKnife = resolveKeymap({ knife: "Alt+Y" }, "mac");
    expect(matchKey(press("¥", { alt: true, code: "KeyY" }), altKnife)).toBe("knife");
    // A Latin letter is taken as typed (AZERTY's A sits on KeyQ).
    expect(matchKey(press("q", { code: "KeyA", meta: true }), mac)).toBeNull();
  });

  it("an override replaces one action's defaults and keeps the rest", () => {
    const keymap = resolveKeymap({ frame: "F", delete: ["X"] }, "mac");
    expect(matchKey(press("f"), keymap)).toBe("frame");
    expect(matchKey(press("h"), keymap)).toBeNull();
    expect(matchKey(press("x"), keymap)).toBe("delete");
    expect(matchKey(press("Delete"), keymap)).toBeNull();
    expect(matchKey(press("Backspace"), keymap)).toBeNull();
    expect(matchKey(press("z", { meta: true }), keymap)).toBe("undo");
    expect(matchKey(press("u"), keymap)).toBe("up");
  });

  it("an empty list unbinds an action", () => {
    expect(matchKey(press("Tab"), resolveKeymap({ tabMenu: [] }, "mac"))).toBeNull();
  });

  it("ignores every key while a text field has focus", () => {
    expect(matchKey(press("Delete"), mac, true)).toBeNull();
    expect(matchKey(press("z", { meta: true }), mac, true)).toBeNull();
    expect(matchKey(press("y"), mac, true)).toBeNull();
    expect(matchKey(press("Escape"), mac, true)).toBeNull();
  });

  it("ignores auto-repeat for hold keys only", () => {
    expect(matchKey(press("y", { repeat: true }), mac)).toBeNull();
    expect(matchKey(press("j", { repeat: true }), mac)).toBeNull();
    expect(matchKey(press("z", { meta: true, repeat: true }), mac)).toBe("undo");
  });
});

describe("resolveKeymap", () => {
  it("rejects unknown actions and unreadable combos, naming them", () => {
    expect(() => resolveKeymap({ frame: "Hyper+H" }, "mac")).toThrow(/"Hyper\+H" for "frame"/);
    const bad: Record<string, string> = { teleport: "T" };
    expect(() => resolveKeymap(bad, "mac")).toThrow(/unknown action "teleport"/);
  });
});

describe("releasesHold", () => {
  it("is true when the held action's key comes up, whatever modifiers are down", () => {
    expect(releasesHold(press("y"), mac, "knife")).toBe(true);
    expect(releasesHold(press("Y", { shift: true }), mac, "knife")).toBe(true);
    expect(releasesHold(press("j"), mac, "knife")).toBe(false);
    expect(releasesHold(press("j"), mac, "wireStroke")).toBe(true);
  });
});

describe("keyLabel", () => {
  it("shows the first combo bound to an action, Mod resolved for the platform", () => {
    expect(keyLabel(mac, "copy")).toBe("Cmd+C");
    expect(keyLabel(other, "copy")).toBe("Ctrl+C");
    expect(keyLabel(mac, "collapse")).toBe("Shift+C");
    expect(keyLabel(mac, "delete")).toBe("Delete");
    expect(keyLabel(mac, "enter")).toBe("I");
    expect(keyLabel(mac, "cancel")).toBe("Esc");
  });

  it("follows an override, and is null for an unbound action", () => {
    const custom = resolveKeymap({ copy: "Ctrl+Alt+K", delete: [] }, "mac");
    expect(keyLabel(custom, "copy")).toBe("Ctrl+Alt+K");
    expect(keyLabel(custom, "delete")).toBeNull();
  });

  it("names keys that are not one character", () => {
    expect(comboLabel({ key: " ", shift: true, alt: false, ctrl: false, meta: false })).toBe("Shift+Space");
    expect(comboLabel({ key: "arrowup", shift: false, alt: false, ctrl: false, meta: true })).toBe("Cmd+Up");
    expect(comboLabel({ key: "backspace", shift: false, alt: false, ctrl: false, meta: false })).toBe("Backspace");
  });
});
