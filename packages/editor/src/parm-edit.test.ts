import { createEditorStore } from "./editor-store.js";
import { createStore, type ParmValue } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { panelEditCommands, parmFieldText, parseParmInput, type PanelEdit } from "./parm-edit.js";
import { blendGraph, knobsGraph, parmTypes } from "./test/parm-fixtures.js";

function commandsFor(edit: PanelEdit) {
  return panelEditCommands(knobsGraph(), parmTypes, "/knobs", edit);
}

function parmSet(parm: string, value: ParmValue) {
  return [{ type: "parm/set", path: "/knobs", parm, value }];
}

describe("panelEditCommands: parms", () => {
  it("dispatches parm/set with the value kind of each parm template", () => {
    expect(commandsFor({ kind: "parm", parm: "count", input: "7" })).toEqual(parmSet("count", 7));
    expect(commandsFor({ kind: "parm", parm: "gain", input: "2" })).toEqual(parmSet("gain", 2));
    expect(commandsFor({ kind: "parm", parm: "gain", input: " 1.25 " })).toEqual(parmSet("gain", 1.25));
    expect(commandsFor({ kind: "parm", parm: "title", input: "42" })).toEqual(parmSet("title", "42"));
    expect(commandsFor({ kind: "parm", parm: "loop", input: true })).toEqual(parmSet("loop", true));
    expect(commandsFor({ kind: "parm", parm: "dir", input: "cclock" })).toEqual(parmSet("dir", "cclock"));
  });

  it("produces values the store accepts, as one undo entry each", () => {
    const store = createStore({ graph: knobsGraph(), types: parmTypes });
    const editorStore = createEditorStore({ store, types: parmTypes });
    const edits: PanelEdit[] = [
      { kind: "parm", parm: "count", input: "7" },
      { kind: "parm", parm: "gain", input: "2" },
      { kind: "parm", parm: "title", input: "42" },
      { kind: "parm", parm: "loop", input: true },
      { kind: "parm", parm: "dir", input: "cclock" },
    ];
    for (const edit of edits) {
      const commands = panelEditCommands(store.getGraph(), parmTypes, "/knobs", edit);
      if (commands === null) throw new Error(`no commands for ${JSON.stringify(edit)}`);
      expect(editorStore.dispatch({ type: "graph/edit", commands: commands }).ok).toBe(true);
    }
    expect(store.getGraph().nodes["/knobs"]?.parms).toEqual({ count: 7, gain: 2, title: "42", loop: true, dir: "cclock" });
    for (let i = 0; i < edits.length; i++) expect(editorStore.undo()).toBe(true);
    expect(store.getGraph()).toEqual(knobsGraph());
  });

  it("keeps a string's text as typed, line breaks and indentation included", () => {
    const snippet = "if (a) {\n    b = 1;\n}\n";
    expect(commandsFor({ kind: "parm", parm: "title", input: snippet })).toEqual(parmSet("title", snippet));
  });

  it("rounds an int field to a whole number", () => {
    expect(commandsFor({ kind: "parm", parm: "count", input: "6.6" })).toEqual(parmSet("count", 7));
  });

  it("stores text that is not a value of the parm's kind as an expression, trimmed", () => {
    expect(commandsFor({ kind: "parm", parm: "count", input: "abc" })).toEqual(parmSet("count", { expr: "abc" }));
    expect(commandsFor({ kind: "parm", parm: "gain", input: " (ch ../box1/sizey) * 2 " })).toEqual(
      parmSet("gain", { expr: "(ch ../box1/sizey) * 2" }),
    );
    expect(commandsFor({ kind: "parm", parm: "gain", input: "Infinity" })).toEqual(parmSet("gain", { expr: "Infinity" }));
    expect(commandsFor({ kind: "parm", parm: "dir", input: "sideways" })).toEqual(parmSet("dir", { expr: "sideways" }));
    expect(commandsFor({ kind: "parm", parm: "loop", input: "(ch count)" })).toEqual(parmSet("loop", { expr: "(ch count)" }));
  });

  it("reads a toggle's text as on or off when it says so", () => {
    expect(commandsFor({ kind: "parm", parm: "loop", input: "1" })).toEqual(parmSet("loop", true));
    expect(commandsFor({ kind: "parm", parm: "loop", input: " On " })).toEqual(parmSet("loop", true));
    expect(commandsFor({ kind: "parm", parm: "loop", input: "true" })).toEqual(parmSet("loop", true));
    expect(commandsFor({ kind: "parm", parm: "loop", input: "off" })).toBeNull();
  });

  it("dispatches nothing for empty text outside a string, or a checked state outside a toggle", () => {
    expect(commandsFor({ kind: "parm", parm: "count", input: "" })).toBeNull();
    expect(commandsFor({ kind: "parm", parm: "gain", input: "  " })).toBeNull();
    expect(commandsFor({ kind: "parm", parm: "title", input: false })).toBeNull();
  });

  it("reads a string wholly wrapped in backticks as an expression, and a backslash before it as an escape", () => {
    expect(commandsFor({ kind: "parm", parm: "title", input: "`(ch ../box1/name)`" })).toEqual(
      parmSet("title", { expr: "(ch ../box1/name)" }),
    );
    expect(commandsFor({ kind: "parm", parm: "title", input: "\\`quoted`" })).toEqual(parmSet("title", "`quoted`"));
    expect(commandsFor({ kind: "parm", parm: "title", input: "box_`$F`.bgeo" })).toEqual(parmSet("title", "box_`$F`.bgeo"));
  });

  it("dispatches nothing when the value does not change, or for an unknown parm or node", () => {
    expect(commandsFor({ kind: "parm", parm: "count", input: "3" })).toBeNull();
    expect(commandsFor({ kind: "parm", parm: "nope", input: "1" })).toBeNull();
    expect(panelEditCommands(knobsGraph(), parmTypes, "/gone", { kind: "parm", parm: "count", input: "1" })).toBeNull();
  });

  it("replaces an expression with a plain value, even one equal to the expression's text", () => {
    const base = knobsGraph();
    const knobs = base.nodes["/knobs"];
    if (knobs === undefined) throw new Error("fixture");
    const parms = { count: { expr: "3" }, gain: { expr: "" }, title: { expr: "hello" }, loop: { expr: "1" }, dir: { expr: "clock" } };
    const graph = { ...base, nodes: { ...base.nodes, "/knobs": { ...knobs, parms } } };
    const edit = (parm: string, input: string | boolean) => panelEditCommands(graph, parmTypes, "/knobs", { kind: "parm", parm, input });
    expect(edit("count", "3")).toEqual(parmSet("count", 3));
    expect(edit("gain", "0.25")).toEqual(parmSet("gain", 0.25));
    expect(edit("title", "hello")).toEqual(parmSet("title", "hello"));
    expect(edit("loop", false)).toEqual(parmSet("loop", false));
    expect(edit("dir", "clock")).toEqual(parmSet("dir", "clock"));
    // Other text is a new expression; the same text changes nothing.
    expect(edit("count", "(ch x)")).toEqual(parmSet("count", { expr: "(ch x)" }));
    expect(edit("title", "`hello`")).toBeNull();
    expect(edit("dir", "clock ")).toEqual(parmSet("dir", "clock"));
  });
});

describe("panelEditCommands: name and flags", () => {
  it("renames with the trimmed name", () => {
    expect(commandsFor({ kind: "rename", name: " dial " })).toEqual([{ type: "node/rename", path: "/knobs", name: "dial" }]);
  });

  it("does not rename to the same name or a malformed one", () => {
    expect(commandsFor({ kind: "rename", name: "knobs" })).toBeNull();
    expect(commandsFor({ kind: "rename", name: "9lives" })).toBeNull();
    expect(commandsFor({ kind: "rename", name: "" })).toBeNull();
  });

  it("toggles bypass", () => {
    expect(commandsFor({ kind: "flag", flag: "bypass" })).toEqual([
      { type: "flag/set", path: "/knobs", flag: "bypass", value: true },
    ]);
    const bypassed = knobsGraph();
    const graph = { ...bypassed, nodes: { ...bypassed.nodes, "/src": { ...bypassed.nodes["/src"]!, flags: { bypass: true as const } } } };
    expect(panelEditCommands(graph, parmTypes, "/src", { kind: "flag", flag: "bypass" })).toEqual([
      { type: "flag/set", path: "/src", flag: "bypass", value: false },
    ]);
  });

  it("sets display on another node and leaves it alone on its holder", () => {
    expect(panelEditCommands(knobsGraph(), parmTypes, "/src", { kind: "flag", flag: "display" })).toEqual([
      { type: "flag/set", path: "/src", flag: "display", value: true },
    ]);
    expect(commandsFor({ kind: "flag", flag: "display" })).toBeNull();
  });
});

describe("panelEditCommands: multi-input reorder", () => {
  function reorder(input: number, direction: "up" | "down") {
    return panelEditCommands(blendGraph(), parmTypes, "/blend", { kind: "reorder", input, direction });
  }

  it("moves a wire one place up or down with wire/reorder", () => {
    expect(reorder(2, "up")).toEqual([{ type: "wire/reorder", node: "/blend", from: 2, to: 1 }]);
    expect(reorder(2, "down")).toEqual([{ type: "wire/reorder", node: "/blend", from: 2, to: 3 }]);
  });

  it("does nothing past either end of the list, on a fixed input, or on a node without a multi-input", () => {
    expect(reorder(1, "up")).toBeNull();
    expect(reorder(3, "down")).toBeNull();
    expect(reorder(0, "down")).toBeNull();
    expect(reorder(7, "up")).toBeNull();
    expect(panelEditCommands(knobsGraph(), parmTypes, "/knobs", { kind: "reorder", input: 0, direction: "down" })).toBeNull();
  });

  it("dispatches as one undo entry that the store applies", () => {
    const store = createStore({ graph: blendGraph(), types: parmTypes });
    const editorStore = createEditorStore({ store, types: parmTypes });
    const commands = reorder(3, "up");
    if (commands === null) throw new Error("expected a reorder");
    expect(editorStore.dispatch({ type: "graph/edit", commands: commands }).ok).toBe(true);
    const layers = store.getGraph().wires.filter((wire) => wire.to.input > 0);
    expect(layers.sort((a, b) => a.to.input - b.to.input).map((wire) => wire.from.node)).toEqual(["/a", "/c", "/b"]);
    expect(editorStore.undo()).toBe(true);
    expect(editorStore.canUndo()).toBe(false);
    expect(store.getGraph()).toEqual(blendGraph());
  });
});

describe("parseParmInput", () => {
  it("accepts negative and exponent numbers", () => {
    expect(parseParmInput({ name: "n", type: "float", default: 0 }, "-1e2")).toBe(-100);
    expect(parseParmInput({ name: "n", type: "int", default: 0 }, "-4")).toBe(-4);
  });

  it("clamps a number to the locked ends of the range, never an expression", () => {
    const count = { name: "count", type: "int", default: 1, range: [0, 10], lockMin: true } as const;
    expect(parseParmInput(count, "-3")).toBe(0);
    expect(parseParmInput(count, "25")).toBe(25);
    expect(parseParmInput(count, "-1 * 3")).toEqual({ expr: "-1 * 3" });
    const mix = { name: "mix", type: "float", default: 0.5, range: [0, 1], lockMin: true, lockMax: true } as const;
    expect(parseParmInput(mix, "1.5")).toBe(1);
    expect(parseParmInput(mix, "-0.2")).toBe(0);
    expect(parseParmInput({ name: "s", type: "float", default: 0, range: [0, 1] }, "4")).toBe(4);
  });

  it("reads a node parm's text as a path, backticks making it an expression as in a string field", () => {
    const template = { name: "block", type: "node", default: "" } as const;
    expect(parseParmInput(template, "../block_end1")).toBe("../block_end1");
    expect(parseParmInput(template, "")).toBe("");
    expect(parseParmInput(template, "`(ch ../a/path)`")).toEqual({ expr: "(ch ../a/path)" });
    expect(parmFieldText("node", { expr: "(ch ../a/path)" })).toBe("`(ch ../a/path)`");
    expect(parmFieldText("node", "/net/end1")).toBe("/net/end1");
  });

  it("treats a menu without items as having no valid token: any text is an expression", () => {
    expect(parseParmInput({ name: "m", type: "menu", default: "a" }, "a")).toEqual({ expr: "a" });
  });
});

describe("parmFieldText", () => {
  const kinds = [
    { name: "n", type: "int", default: 0 },
    { name: "n", type: "float", default: 0 },
    { name: "n", type: "string", default: "" },
    { name: "n", type: "toggle", default: false },
    { name: "n", type: "menu", default: "a", menuItems: ["a", "b"] },
  ] as const;

  it("shows an expression's text, in backticks in a string field", () => {
    expect(parmFieldText("float", { expr: "(ch x) * 2" })).toBe("(ch x) * 2");
    expect(parmFieldText("toggle", { expr: "(ch x)" })).toBe("(ch x)");
    expect(parmFieldText("string", { expr: "(ch ../a/name)" })).toBe("`(ch ../a/name)`");
  });

  it("escapes a literal string that would read as an expression", () => {
    expect(parmFieldText("string", "`x`")).toBe("\\`x`");
    expect(parmFieldText("string", "\\`x`")).toBe("\\\\`x`");
    expect(parmFieldText("string", "`")).toBe("`");
    expect(parmFieldText("string", "a`x`")).toBe("a`x`");
  });

  it("is read back by parseParmInput as the same value", () => {
    const values = [
      [kinds[0], 7],
      [kinds[1], -0.25],
      [kinds[2], "plain"],
      [kinds[2], "`x`"],
      [kinds[2], "\\`x`"],
      [kinds[2], "``"],
      [kinds[2], { expr: "a`b" }],
      [kinds[2], { expr: "" }],
      [kinds[3], true],
      [kinds[3], false],
      [kinds[4], "b"],
      [kinds[0], { expr: "(ch ../a/n) + 1" }],
      [kinds[4], { expr: "(ch x)" }],
    ] as const;
    for (const [template, value] of values) {
      expect(parseParmInput(template, parmFieldText(template.type, value))).toEqual(value);
    }
  });
});
