import { createStore, type Graph, type ParmValue } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { createEditorStore } from "./editor-store.js";
import { parmSetCommands, pastedParmValue, valueTemplateOf, valueWithoutExpression } from "./parm-paste.js";
import { knobsParms, parmTypes } from "./test/parm-fixtures.js";

const knobs = (parms: Record<string, ParmValue> = {}) => ({
  type: "test::knobs::v1",
  parms: { ...knobsParms, ...parms },
  flags: {},
});

/** `/box1` and `/transform1` side by side, `/geo1/inner/n` two levels down, and a subnet `/sub` with its fixed parms. */
function graph(): Graph {
  return {
    nodes: {
      "/box1": knobs({ gain: 2, title: "box", count: 4 }),
      "/transform1": { ...knobs(), flags: { display: true } },
      "/geo1": { type: "core::subnet::v1", parms: { inputs: 4, outputs: 1 }, flags: {} },
      "/geo1/inner": { type: "core::subnet::v1", parms: { inputs: 4, outputs: 1 }, flags: {} },
      "/geo1/inner/n": { ...knobs({ gain: { expr: "(ch ../../../box1/gain) * 2" } }), flags: { display: true } },
    },
    wires: [],
  };
}

const sizey = { node: "/box1", parm: "gain" };

describe("pastedParmValue: references", () => {
  it("writes a relative reference from the receiving node", () => {
    expect(pastedParmValue(graph(), parmTypes, sizey, "/transform1", "gain", "relative-reference")).toEqual({
      expr: "(ch ../box1/gain)",
    });
    expect(pastedParmValue(graph(), parmTypes, sizey, "/geo1/inner/n", "count", "relative-reference")).toEqual({
      expr: "(ch ../../../box1/gain)",
    });
    expect(pastedParmValue(graph(), parmTypes, sizey, "/box1", "count", "relative-reference")).toEqual({ expr: "(ch gain)" });
  });

  it("writes an absolute reference", () => {
    expect(pastedParmValue(graph(), parmTypes, sizey, "/geo1/inner/n", "title", "absolute-reference")).toEqual({
      expr: "(ch /box1/gain)",
    });
  });

  it("refuses a reference to the parm itself, a parm fixed at creation, and a parm the node lacks", () => {
    expect(pastedParmValue(graph(), parmTypes, sizey, "/box1", "gain", "relative-reference")).toBeNull();
    expect(pastedParmValue(graph(), parmTypes, sizey, "/geo1", "inputs", "relative-reference")).toBeNull();
    expect(pastedParmValue(graph(), parmTypes, sizey, "/transform1", "nope", "absolute-reference")).toBeNull();
    expect(pastedParmValue(graph(), parmTypes, sizey, "/gone", "gain", "absolute-reference")).toBeNull();
  });
});

describe("pastedParmValue: values", () => {
  it("pastes a plain value, converted to the receiving parm's kind through its text", () => {
    const paste = (parm: string, into: string) =>
      pastedParmValue(graph(), parmTypes, { node: "/box1", parm }, "/transform1", into, "value");
    expect(paste("gain", "gain")).toBe(2);
    expect(paste("gain", "title")).toBe("2");
    expect(paste("count", "gain")).toBe(4);
    expect(paste("title", "title")).toBe("box");
    expect(paste("loop", "loop")).toBe(false);
    expect(paste("count", "loop")).toBeNull();
    expect(paste("title", "gain")).toBeNull();
    expect(paste("dir", "title")).toBe("clock");
  });

  it("pastes an expression as it is, its references rewritten to keep their targets from the new holder", () => {
    const value = pastedParmValue(graph(), parmTypes, { node: "/geo1/inner/n", parm: "gain" }, "/transform1", "count", "value");
    expect(value).toEqual({ expr: "(ch ../box1/gain) * 2" });
  });

  it("pastes nothing from a node that is gone", () => {
    expect(pastedParmValue(graph(), parmTypes, { node: "/gone", parm: "gain" }, "/transform1", "gain", "value")).toBeNull();
  });
});

describe("valueWithoutExpression", () => {
  const gain = valueTemplateOf(graph(), parmTypes, "/box1", "gain");
  const title = valueTemplateOf(graph(), parmTypes, "/box1", "title");
  const loop = valueTemplateOf(graph(), parmTypes, "/box1", "loop");
  if (gain === null || title === null || loop === null) throw new Error("fixture");

  it("keeps the host's value of the expression when it is a value of the parm's kind", () => {
    expect(valueWithoutExpression(gain, 7.5)).toBe(7.5);
    expect(valueWithoutExpression(title, "evaluated")).toBe("evaluated");
    expect(valueWithoutExpression(loop, true)).toBe(true);
    expect(valueWithoutExpression(loop, 1)).toBe(true);
  });

  it("falls back to the default without one, or with one of another kind", () => {
    expect(valueWithoutExpression(gain, undefined)).toBe(0.5);
    expect(valueWithoutExpression(gain, "abc")).toBe(0.5);
    expect(valueWithoutExpression(gain, { expr: "1" })).toBe(0.5);
    expect(valueWithoutExpression(title, false)).toBe("hello");
  });
});

describe("parmSetCommands", () => {
  it("sets a value, as one undo entry the store applies", () => {
    const store = createStore({ graph: graph(), types: parmTypes });
    const editorStore = createEditorStore({ store, types: parmTypes });
    const commands = parmSetCommands(store.getGraph(), parmTypes, "/transform1", "gain", { expr: "(ch ../box1/gain)" });
    expect(commands).toEqual([{ type: "parm/set", path: "/transform1", parm: "gain", value: { expr: "(ch ../box1/gain)" } }]);
    if (commands === null) throw new Error("expected commands");
    expect(editorStore.dispatch({ type: "graph/edit", commands }).ok).toBe(true);
    expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(graph());
  });

  it("is null when nothing changes or the parm cannot be set", () => {
    expect(parmSetCommands(graph(), parmTypes, "/box1", "gain", 2)).toBeNull();
    expect(parmSetCommands(graph(), parmTypes, "/geo1/inner/n", "gain", { expr: "(ch ../../../box1/gain) * 2" })).toBeNull();
    expect(parmSetCommands(graph(), parmTypes, "/geo1", "inputs", 5)).toBeNull();
    expect(parmSetCommands(graph(), parmTypes, "/box1", "nope", 1)).toBeNull();
  });
});
