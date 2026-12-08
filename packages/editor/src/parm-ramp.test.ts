import { applyTransaction, type HeldRampKey } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import {
  addRampKeyCommands,
  cssColour,
  rampCurvePoints,
  rampDragParms,
  rampGradientColours,
  rampPointKey,
  rampValueY,
  rampViewRange,
  RAMP_SAMPLES,
} from "./parm-ramp.js";
import { rampGraph, rampTypes } from "./test/folder-fixtures.js";

const line: HeldRampKey[] = [
  { index: 1, pos: 0, value: 0, interp: "linear" },
  { index: 2, pos: 1, value: 1, interp: "linear" },
];

describe("ramp editor geometry (ADR 0042)", () => {
  it("shows 0 to 1, grown to take in every key", () => {
    expect(rampViewRange(line)).toEqual([0, 1]);
    expect(rampViewRange([...line, { index: 3, pos: 0.5, value: -2, interp: "linear" }])).toEqual([-2, 1]);
  });

  it("draws the curve top-down across the samples", () => {
    const points = rampCurvePoints(line, [0, 1]).split(" ");
    expect(points).toHaveLength(RAMP_SAMPLES + 1);
    expect(points[0]).toBe("0,1");
    expect(points[RAMP_SAMPLES / 2]).toBe("0.5,0.5");
    expect(points[RAMP_SAMPLES]).toBe("1,0");
    expect(rampValueY(2, [0, 4])).toBe(0.5);
  });

  it("reads a point as a key, clamping the position", () => {
    expect(rampPointKey(0.25, 0.25, [0, 2])).toEqual({ pos: 0.25, value: 1.5 });
    expect(rampPointKey(-0.5, 1, [0, 1])).toEqual({ pos: 0, value: 0 });
  });

  it("colours a gradient per sample, clamped", () => {
    const colours = rampGradientColours([
      { index: 1, pos: 0, value: [0, 0, 0], interp: "linear" },
      { index: 2, pos: 1, value: [2, 0, 1], interp: "linear" },
    ]);
    expect(colours).toHaveLength(RAMP_SAMPLES);
    expect(colours[RAMP_SAMPLES - 1]).toBe("rgb(255, 0, 253)");
    expect(cssColour(0.5)).toBe("rgb(128, 128, 128)");
  });

  it("drags a float key's position and value, a colour key's position", () => {
    expect(rampDragParms("width", "float", 2)).toEqual(["width2pos", "width2value"]);
    expect(rampDragParms("tint", "color", 1)).toEqual(["tint1pos"]);
  });
});

describe("addRampKeyCommands (ADR 0042)", () => {
  it("adds a float key after the last one, at the point, as one transaction", () => {
    const commands = addRampKeyCommands("/r", { name: "width", ramp: "float", keys: line, count: 2 }, 0.3, 0.7);
    const result = applyTransaction(rampGraph(), commands, rampTypes);
    expect(result.ok && result.graph.nodes["/r"]?.parms).toMatchObject({ width: 3, width3pos: 0.3, width3value: 0.7 });
  });

  it("adds a colour key with the gradient's colour there", () => {
    const keys: HeldRampKey[] = [
      { index: 1, pos: 0, value: [0, 0, 0], interp: "linear" },
      { index: 2, pos: 1, value: [1, 1, 1], interp: "linear" },
    ];
    const commands = addRampKeyCommands("/r", { name: "tint", ramp: "color", keys, count: 2 }, 0.25, 0);
    const result = applyTransaction(rampGraph(), commands, rampTypes);
    expect(result.ok && result.graph.nodes["/r"]?.parms).toMatchObject({ tint: 3, tint3pos: 0.25, tint3cr: 0.25, tint3cg: 0.25, tint3cb: 0.25 });
  });
});
