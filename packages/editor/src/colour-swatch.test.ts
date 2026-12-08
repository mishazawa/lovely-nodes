import { createRegistry, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { colourPickCommands, hexComponents, swatchHex } from "./colour-swatch.js";

const types = createRegistry([
  {
    type: "test::colour::v1",
    inputs: [],
    outputs: [],
    parms: [
      { name: "cd", type: "color", default: 1, size: 4 },
      { name: "t", type: "float", default: 0, size: 3 },
    ],
  },
]);

function graph(parms: Graph["nodes"][string]["parms"]): Graph {
  return { nodes: { "/c": { type: "test::colour::v1", parms, flags: { display: true } } }, wires: [] };
}

describe("swatchHex", () => {
  it("draws red, green and blue clamped to 0–1, an expression as 0", () => {
    expect(swatchHex([1, 0.5, 0])).toBe("#ff8000");
    expect(swatchHex([2, -1, { expr: "(ch x)" }, 0.3])).toBe("#ff0000");
  });
});

describe("hexComponents", () => {
  it("reads #rrggbb as floats that draw back as the same colour", () => {
    expect(hexComponents("#ff8000")).toEqual([1, 0.502, 0]);
    expect(swatchHex(hexComponents("#123456") ?? [])).toBe("#123456");
    expect(hexComponents("red")).toBeNull();
  });
});

describe("colourPickCommands", () => {
  const before = graph({ cdr: 1, cdg: { expr: "(ch cdr)" }, cdb: 1, cda: 0.5, tx: 0, ty: 0, tz: 0 });

  it("sets each changed component of the colour, expressions replaced, alpha left alone", () => {
    expect(colourPickCommands(before, types, "/c", "cd", "#ff0000")).toEqual([
      { type: "parm/set", path: "/c", parm: "cdg", value: 0 },
      { type: "parm/set", path: "/c", parm: "cdb", value: 0 },
    ]);
  });

  it("is null when nothing changes or there is no such colour", () => {
    expect(colourPickCommands(graph({ cdr: 1, cdg: 1, cdb: 1, cda: 1, tx: 0, ty: 0, tz: 0 }), types, "/c", "cd", "#ffffff")).toBeNull();
    expect(colourPickCommands(before, types, "/c", "t", "#ff0000")).toBeNull();
    expect(colourPickCommands(before, types, "/gone", "cd", "#ff0000")).toBeNull();
    expect(colourPickCommands(before, types, "/c", "cd", "nope")).toBeNull();
  });
});
