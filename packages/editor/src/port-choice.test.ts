import { describe, expect, it } from "vitest";
import { chooseInput, chooseOutput, wireSourceType } from "./port-choice.js";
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
