import type { GraphNode } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import type { OperationDeclaration } from "../operations/index.js";
import { nodeParms } from "./parms.js";

const declaration: OperationDeclaration = {
  name: "probe",
  label: "Probe",
  description: "Has one parm of each plain kind.",
  inputs: [],
  parms: [
    { name: "count", label: "Count", kind: "int", default: 3, help: "An int." },
    { name: "scale", label: "Scale", kind: "float", default: 1.5, help: "A float." },
    { name: "label", label: "Label", kind: "string", default: "a", help: "A string." },
    { name: "on", label: "On", kind: "toggle", default: false, help: "A toggle." },
  ],
};

/** A node with stored parm values of any shape (a newer lovely-nodes stores `{ expr }`). */
function nodeWith(parms: Record<string, unknown>): GraphNode {
  return { type: "sop::probe::v1", parms, flags: {} } as unknown as GraphNode;
}

describe("nodeParms", () => {
  it("fills a missing parm from its default", () => {
    expect(nodeParms(nodeWith({ count: 7 }), declaration)).toEqual({
      type: "parms",
      parms: { count: 7, scale: 1.5, label: "a", on: false },
    });
  });

  it("passes plain values through unchanged", () => {
    const stored = { count: 0, scale: -2.25, label: "", on: true };
    expect(nodeParms(nodeWith(stored), declaration)).toEqual({ type: "parms", parms: stored });
  });

  it("reports a non-plain value (a parm expression) as a problem naming the parm", () => {
    const result = nodeParms(nodeWith({ scale: { expr: "(ch ../box1/sx) * 2" } }), declaration);
    expect(result.type).toBe("problem");
    expect(result.type === "problem" && result.message).toContain("'scale'");
  });

  it("ignores inherited keys and undeclared parms", () => {
    const stored = Object.create({ count: 99, label: "inherited" }) as Record<string, unknown>;
    stored["extra"] = "not declared";
    const result = nodeParms(nodeWith(stored), declaration);
    expect(result).toEqual({ type: "parms", parms: { count: 3, scale: 1.5, label: "a", on: false } });
  });
});
