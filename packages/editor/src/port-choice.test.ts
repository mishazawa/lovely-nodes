import { describe, expect, it } from "vitest";
import { chooseFreeInput, chooseInput, chooseOutput, wireSourceType, type InputOccupancy } from "./port-choice.js";
import { graphOf, node, wire } from "./test/fixtures.js";
import { insertTypes } from "./test/insert-fixtures.js";

function ports(name: string) {
  const found = insertTypes[name.includes("::") ? name : `test::${name}::v1`];
  if (found === undefined) throw new Error(`no type ${name}`);
  return found;
}

describe("chooseInput", () => {
  it("takes the first fixed input accepting the type", () => {
    expect(chooseInput(ports("overlay"), "video")).toEqual({ input: 0, accepted: true });
    expect(chooseInput(ports("mix"), "video")).toEqual({ input: 0, accepted: true });
  });

  it("falls back to the multi-input, whose first wire follows the fixed inputs", () => {
    expect(chooseInput(ports("mix"), "audio")).toEqual({ input: 1, accepted: true });
    expect(chooseInput(ports("merge"), "video")).toEqual({ input: 0, accepted: true });
  });

  it("goes into input 0, not accepted, when nothing accepts the type", () => {
    expect(chooseInput(ports("filter"), "audio")).toEqual({ input: 0, accepted: false });
    expect(chooseInput(ports("merge"), "audio")).toEqual({ input: 0, accepted: false });
  });

  it("takes input 0 for an unknown type, and nothing on a node without inputs", () => {
    expect(chooseInput(ports("filter"), null)).toEqual({ input: 0, accepted: true });
    expect(chooseInput(ports("source"), "video")).toBeNull();
  });
});

describe("chooseFreeInput", () => {
  const free: InputOccupancy = { occupied: new Set(), kept: new Set(), multiWires: 0 };
  const taken = (occupied: number[], kept: number[] = [], multiWires = 0): InputOccupancy => ({
    occupied: new Set(occupied),
    kept: new Set(kept),
    multiWires,
  });

  it("takes the first free fixed input accepting the type", () => {
    expect(chooseFreeInput(ports("overlay"), "video", free)).toEqual({ input: 0, accepted: true });
    expect(chooseFreeInput(ports("overlay"), "video", taken([0]))).toEqual({ input: 1, accepted: true });
    expect(chooseFreeInput(ports("overlay"), "video", taken([0, 1]))).toEqual({ input: 2, accepted: true });
  });

  it("appends onto the multi-input before replacing an occupied fixed input", () => {
    expect(chooseFreeInput(ports("merge"), "video", taken([], [], 2))).toEqual({ input: 2, accepted: true });
    expect(chooseFreeInput(ports("mix"), "audio", taken([0], [], 1))).toEqual({ input: 2, accepted: true });
  });

  it("replaces the first occupied fixed input that accepts the type, unless kept", () => {
    expect(chooseFreeInput(ports("overlay"), "video", taken([0, 1, 2]))).toEqual({ input: 0, accepted: true });
    expect(chooseFreeInput(ports("overlay"), "video", taken([0, 1, 2], [0]))).toEqual({ input: 1, accepted: true });
    expect(chooseFreeInput(ports("filter"), "video", taken([0], [0]))).toBeNull();
  });

  it("goes into input 0, not accepted, when nothing accepts the type; a multi-only node appends", () => {
    expect(chooseFreeInput(ports("filter"), "audio", taken([0]))).toEqual({ input: 0, accepted: false });
    expect(chooseFreeInput(ports("filter"), "audio", taken([0], [0]))).toBeNull();
    expect(chooseFreeInput(ports("merge"), "audio", taken([], [], 3))).toEqual({ input: 3, accepted: false });
  });

  it("an unknown type is accepted everywhere; a node without inputs takes nothing", () => {
    expect(chooseFreeInput(ports("filter"), null, free)).toEqual({ input: 0, accepted: true });
    expect(chooseFreeInput(ports("source"), "video", free)).toBeNull();
  });
});

describe("chooseOutput", () => {
  it("takes the first output whose type the consumer's input accepts, else output 0", () => {
    expect(chooseOutput(ports("split"), { accepts: ["video"] })).toBe(1);
    expect(chooseOutput(ports("split"), { accepts: ["audio"] })).toBe(0);
    expect(chooseOutput(ports("split"), { accepts: ["subtitle"] })).toBe(0);
    expect(chooseOutput(ports("split"), undefined)).toBe(0);
    expect(chooseOutput(ports("sink"), { accepts: ["video"] })).toBeNull();
  });
});

describe("wireSourceType", () => {
  it("looks through dots, as validate does", () => {
    const graph = graphOf(
      { "/a": node("audio"), "/dot": { type: "core::dot::v1", parms: {}, flags: {} }, "/lone": { type: "core::dot::v1", parms: {}, flags: {} } },
      [wire("/a", "/dot")],
    );
    expect(wireSourceType(graph, insertTypes, { node: "/a", output: 0 })).toBe("audio");
    expect(wireSourceType(graph, insertTypes, { node: "/dot", output: 0 })).toBe("audio");
    expect(wireSourceType(graph, insertTypes, { node: "/lone", output: 0 })).toBeNull();
  });
});
