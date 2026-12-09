import { describe, expect, it } from "vitest";
import { declaredParms, findParm, instanceName, multiparmCount, type MultiParmDeclaration, type OperationDeclaration } from "./declaration.js";

const points: MultiParmDeclaration = {
  name: "points",
  label: "Number of Points",
  default: 0,
  help: "A count.",
  parms: [
    { name: "usept#", label: "Use", kind: "toggle", default: true, help: "Per point." },
    { name: "pt#x", label: "X", kind: "float", default: 0, help: "Per point." },
  ],
};

const declaration: OperationDeclaration = {
  name: "probe",
  label: "Probe",
  description: "A multiparm.",
  inputs: [],
  parms: [{ name: "keep", label: "Keep", kind: "toggle", default: false, help: "Plain." }],
  multiparms: [points],
};

describe("multiparm helpers", () => {
  it("numbers a block parm's name", () => {
    expect(instanceName("pt#x", 12)).toBe("pt12x");
  });

  it("reads the count as a whole number from 0", () => {
    expect(multiparmCount({ points: 3 }, points)).toBe(3);
    expect(multiparmCount({ points: 2.7 }, points)).toBe(2);
    expect(multiparmCount({ points: -1 }, points)).toBe(0);
    expect(multiparmCount({ points: "4" }, points)).toBe(0);
  });

  it("finds plain parms, the count and any instance's block parm by its stored name", () => {
    expect(findParm(declaration, "keep")?.kind).toBe("toggle");
    expect(findParm(declaration, "points")).toMatchObject({ kind: "int", default: 0 });
    expect(findParm(declaration, "pt12x")).toMatchObject({ name: "pt12x", kind: "float" });
    expect(findParm(declaration, "usept3")).toMatchObject({ name: "usept3", kind: "toggle" });
    expect(findParm(declaration, "pt0x")).toBeUndefined();
    expect(findParm(declaration, "ptx")).toBeUndefined();
    expect(findParm(declaration, "other")).toBeUndefined();
  });

  it("lists every parm of a node: plain, count, then each instance's block", () => {
    expect(declaredParms(declaration, { points: 2 }).map((parm) => parm.name)).toEqual(["keep", "points", "usept1", "pt1x", "usept2", "pt2x"]);
  });
});
