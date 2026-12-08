// Display options: parsing what was stored, the shading cycle, storage that fails.
import { describe, expect, it } from "vitest";
import { DEFAULT_DISPLAY_OPTIONS, loadDisplayOptions, nextShading, parseDisplayOptions, saveDisplayOptions, type OptionStorage } from "./displayOptions.js";

function memoryStorage(): OptionStorage & { readonly items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

describe("parseDisplayOptions", () => {
  it("keeps known fields of the right type and defaults the rest", () => {
    expect(parseDisplayOptions(null)).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(parseDisplayOptions("not json")).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(parseDisplayOptions('{"points": true, "pointNumbers": "yes", "shading": "wireframe", "extra": 1}')).toEqual({
      ...DEFAULT_DISPLAY_OPTIONS,
      points: true,
      shading: "wireframe",
    });
    expect(parseDisplayOptions('{"shading": "toon"}').shading).toBe("shadedWire");
  });
});

describe("nextShading", () => {
  it("cycles wireframe, shaded, shaded + wire", () => {
    expect(nextShading("wireframe")).toBe("shaded");
    expect(nextShading("shaded")).toBe("shadedWire");
    expect(nextShading("shadedWire")).toBe("wireframe");
  });
});

describe("loadDisplayOptions and saveDisplayOptions", () => {
  it("round-trips through storage", () => {
    const storage = memoryStorage();
    const options = { ...DEFAULT_DISPLAY_OPTIONS, primitiveNumbers: true };
    saveDisplayOptions(storage, options);
    expect(loadDisplayOptions(storage)).toEqual(options);
  });

  it("falls back to the defaults when storage is missing or throws", () => {
    const broken: OptionStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadDisplayOptions(undefined)).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(loadDisplayOptions(broken)).toEqual(DEFAULT_DISPLAY_OPTIONS);
    expect(() => saveDisplayOptions(broken, DEFAULT_DISPLAY_OPTIONS)).not.toThrow();
  });
});
