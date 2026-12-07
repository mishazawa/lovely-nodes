import { describe, expect, it } from "vitest";
import { DEFAULT_PALETTE, PALETTE_VARIABLES, paletteDeclarations, readPalette } from "./draw-palette.js";

describe("readPalette", () => {
  it("takes each colour from its custom property, trimmed", () => {
    const palette = readPalette((variable) => (variable === "--ln-accent" ? "  rebeccapurple " : ""));
    expect(palette.accent).toBe("rebeccapurple");
  });

  it("keeps the default of an unset property", () => {
    expect(readPalette(() => "")).toEqual(DEFAULT_PALETTE);
  });

  it("reads every entry from its own property", () => {
    const variables = Object.values(PALETTE_VARIABLES);
    expect(new Set(variables).size).toBe(variables.length);
    const palette = readPalette((variable) => variable);
    for (const [key, variable] of Object.entries(PALETTE_VARIABLES)) expect(palette[key as keyof typeof palette]).toBe(variable);
  });
});

describe("paletteDeclarations", () => {
  it("declares every default for the stylesheet", () => {
    const css = paletteDeclarations();
    expect(css).toContain(`--ln-accent: ${DEFAULT_PALETTE.accent};`);
    expect(css).toContain(`--ln-font: ${DEFAULT_PALETTE.font};`);
  });
});
