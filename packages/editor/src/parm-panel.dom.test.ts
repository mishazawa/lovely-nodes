// Runs in a real browser (ADR 0025): the panel's behaviour here depends on the order
// in which a browser commits a field, moves the focus and delivers a click.
import { createRegistry, createStore, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createEditorStore, type EditorStore } from "./editor-store.js";
import { mountParmPanel, type ChooseFile, type FileChoiceRequest } from "./parm-panel.js";
import type { ParmMenuItems } from "./parm-menu.js";
import type { ParmPress } from "./parm-press.js";
import { addGraph, addTypes, cacheGraph, knobsGraph, parmTypes } from "./test/parm-fixtures.js";
import { conditionGraph, conditionTypes, folderTypes, mountainGraph, rampGraph, rampTypes } from "./test/folder-fixtures.js";

/** A node with a code snippet (a multi-line string parm) and a one-line one. */
const wrangleTypes: NodeTypeRegistry = createRegistry([
  {
    type: "test::wrangle::v1",
    inputs: [],
    outputs: [],
    parms: [
      { name: "snippet", label: "Snippet", type: "string", default: "", multiline: true },
      { name: "group", label: "Group", type: "string", default: "" },
    ],
  },
]);

function wrangleGraph(snippet: string): Graph {
  return { nodes: { "/w": { type: "test::wrangle::v1", parms: { snippet, group: "" }, flags: { display: true } } }, wires: [] };
}

type Mounted = {
  readonly element: HTMLElement;
  readonly editorStore: EditorStore;
  /** The panel's control with this `data-field`, as it is now (a redraw makes new ones). */
  readonly field: <T extends HTMLElement = HTMLInputElement>(name: string) => T;
  readonly node: (path: Path) => Graph["nodes"][Path] | undefined;
};

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/**
 * The panel over a fresh editor store, showing the node at `path`; `presses`
 * collects the button presses, `parmMenuItems` gives the host menus' choices.
 */
function mount(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path,
  presses: ParmPress[] = [],
  parmMenuItems?: ParmMenuItems,
  chooseFile?: ChooseFile,
): Mounted {
  const element = document.createElement("div");
  element.style.width = "420px";
  document.body.append(element);
  const store = createStore({ graph, types });
  const editorStore = createEditorStore({ store, types, onParmPress: (press) => presses.push(press) });
  editorStore.dispatch({ type: "selection/set", nodes: [path] });
  const panel = mountParmPanel({ element, editorStore, parmMenuItems, chooseFile });
  cleanups.push(() => {
    panel.destroy();
    editorStore.destroy();
    element.remove();
  });
  const field = <T extends HTMLElement = HTMLInputElement>(name: string): T => {
    const found = element.querySelector<T>(`[data-field="${name}"]`);
    if (found === null) throw new Error(`no field ${name}`);
    return found;
  };
  return { element, editorStore, field, node: (at) => store.getGraph().nodes[at] };
}

function focusedField(): string | null {
  const active = document.activeElement;
  return active instanceof HTMLElement ? (active.dataset["field"] ?? null) : null;
}

/** Long enough for a redraw the panel put off to the next task. */
function nextTasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 60));
}

/** Replaces what a text field holds by typing, without committing it. */
async function typeInto(field: HTMLInputElement, text: string): Promise<void> {
  await userEvent.click(field);
  // The select-all key differs by platform; the typing over the selection is real.
  field.select();
  await userEvent.keyboard(text);
}

describe("Parameter panel: moving on from an edited field", () => {
  it("commits the field and still delivers the click to a button", async () => {
    const { field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    await typeInto(field("parm-title"), "changed");
    expect(node("/knobs")?.parms["title"]).toBe("hello");

    await userEvent.click(field("flag-bypass"));
    expect(node("/knobs")?.parms["title"]).toBe("changed");
    expect(node("/knobs")?.flags.bypass).toBe(true);
    await expect.poll(() => field("flag-bypass").getAttribute("aria-pressed")).toBe("true");
    expect(focusedField()).toBe("flag-bypass");
  });

  it("keeps the focus on the field Tab moves to, its value selected", async () => {
    const { field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    await typeInto(field("parm-gain"), "0.25");
    await userEvent.tab();
    await userEvent.tab();
    await nextTasks();
    expect(node("/knobs")?.parms["gain"]).toBe(0.25);
    // Past the gain slider, onto the title.
    expect(focusedField()).toBe("parm-title");
    const title = field("parm-title");
    expect([title.selectionStart, title.selectionEnd]).toEqual([0, "hello".length]);
    await userEvent.keyboard("typed over");
    expect(field("parm-title").value).toBe("typed over");
  });

  it("keeps the focus in the field clicked into, which goes on taking text", async () => {
    const { field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    await typeInto(field("parm-count"), "7");
    await userEvent.click(field("parm-title"));
    await nextTasks();
    expect(node("/knobs")?.parms["count"]).toBe(7);
    expect(focusedField()).toBe("parm-title");
    field("parm-title").select();
    await userEvent.keyboard("next");
    await userEvent.tab();
    await nextTasks();
    expect(node("/knobs")?.parms["title"]).toBe("next");
    expect(focusedField()).toBe("parm-loop");
  });

  it("sends a button's edit to the node a name just committed has renamed", async () => {
    const { element, field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    await typeInto(field("name"), "dials");
    await userEvent.click(field("flag-bypass"));
    expect(node("/knobs")).toBeUndefined();
    expect(node("/dials")?.flags.bypass).toBe(true);
    await expect.poll(() => element.querySelector(".ln-panel-title")?.textContent).toBe("dials");
    expect(field("flag-bypass").getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the stored value again after text that is not a value of the parm", async () => {
    const { field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    await typeInto(field("parm-count"), "6.6");
    await userEvent.tab();
    await expect.poll(() => field("parm-count").value).toBe("7");
    expect(node("/knobs")?.parms["count"]).toBe(7);

    await userEvent.click(field("parm-count"));
    field("parm-count").select();
    await userEvent.keyboard("{Backspace}");
    await userEvent.tab();
    await expect.poll(() => field("parm-count").value).toBe("7");
    expect(node("/knobs")?.parms["count"]).toBe(7);
  });
});

describe("Parameter panel: a menu pressed right after an edit", () => {
  it("is not replaced while its list may be open, and the pick lands on the renamed node", async () => {
    const { element, field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    await typeInto(field("name"), "dials");
    const menu = field<HTMLSelectElement>("parm-dir");
    await userEvent.click(menu);
    await nextTasks();
    // The name is committed, but the redraw waits for the menu.
    expect(node("/dials")).toBeDefined();
    expect(field<HTMLSelectElement>("parm-dir")).toBe(menu);
    expect(element.querySelector(".ln-panel-title")?.textContent).toBe("knobs");

    await userEvent.selectOptions(menu, "cclock");
    expect(node("/dials")?.parms["dir"]).toBe("cclock");
    await expect.poll(() => element.querySelector(".ln-panel-title")?.textContent).toBe("dials");
    expect(field<HTMLSelectElement>("parm-dir").value).toBe("cclock");
  });

  it("redraws once the menu is left without a pick", async () => {
    const { element, field } = mount(knobsGraph(), parmTypes, "/knobs");
    await typeInto(field("name"), "dials");
    const menu = field<HTMLSelectElement>("parm-dir");
    await userEvent.click(menu);
    await nextTasks();
    expect(element.querySelector(".ln-panel-title")?.textContent).toBe("knobs");

    await userEvent.keyboard("{Escape}");
    await userEvent.click(field("parm-title"));
    await expect.poll(() => element.querySelector(".ln-panel-title")?.textContent).toBe("dials");
    expect(focusedField()).toBe("parm-title");
  });

  it("picks from a menu with nothing pending, as one undo entry", async () => {
    const { editorStore, field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    await userEvent.selectOptions(field<HTMLSelectElement>("parm-dir"), "cclock");
    expect(node("/knobs")?.parms["dir"]).toBe("cclock");
    await expect.poll(() => field<HTMLSelectElement>("parm-dir").value).toBe("cclock");
    expect(editorStore.undo()).toBe(true);
    await expect.poll(() => field<HTMLSelectElement>("parm-dir").value).toBe("clock");
    expect(editorStore.canUndo()).toBe(false);
  });
});

describe("Parameter panel: a multi-line string parm", () => {
  it("is a textarea holding the text as it is stored", () => {
    const { field } = mount(wrangleGraph("a = 1;\nb = 2;"), wrangleTypes, "/w");
    const area = field<HTMLTextAreaElement>("parm-snippet");
    expect(area.tagName).toBe("TEXTAREA");
    expect(area.value).toBe("a = 1;\nb = 2;");
    expect(field("parm-group").tagName).toBe("INPUT");
  });

  it("takes Enter as a line break and Tab as indentation, committing nothing yet", async () => {
    const { field, node } = mount(wrangleGraph("if (a) {"), wrangleTypes, "/w");
    const area = field<HTMLTextAreaElement>("parm-snippet");
    await userEvent.click(area);
    area.setSelectionRange(area.value.length, area.value.length);
    await userEvent.keyboard("{Enter}{Tab}b = 1;");
    expect(area.value).toBe("if (a) {\n    b = 1;");
    expect(focusedField()).toBe("parm-snippet");
    expect(node("/w")?.parms["snippet"]).toBe("if (a) {");
  });

  it("commits on Ctrl+Enter, keeping the focus and the caret, as one undo entry", async () => {
    const { editorStore, field, node } = mount(wrangleGraph("ab"), wrangleTypes, "/w");
    const area = field<HTMLTextAreaElement>("parm-snippet");
    await userEvent.click(area);
    area.setSelectionRange(1, 1);
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(node("/w")?.parms["snippet"]).toBe("a\nb");
    await nextTasks();
    expect(focusedField()).toBe("parm-snippet");
    const redrawn = field<HTMLTextAreaElement>("parm-snippet");
    expect(redrawn.value).toBe("a\nb");
    expect([redrawn.selectionStart, redrawn.selectionEnd]).toEqual([2, 2]);

    expect(editorStore.undo()).toBe(true);
    expect(node("/w")?.parms["snippet"]).toBe("ab");
    expect(editorStore.canUndo()).toBe(false);
    await expect.poll(() => field<HTMLTextAreaElement>("parm-snippet").value).toBe("ab");
  });

  it("commits when the field is left, the focus staying where it went", async () => {
    const { field, node } = mount(wrangleGraph(""), wrangleTypes, "/w");
    await userEvent.click(field("parm-snippet"));
    await userEvent.keyboard("x = 1;{Enter}y = 2;");
    await userEvent.click(field("parm-group"));
    await nextTasks();
    expect(node("/w")?.parms["snippet"]).toBe("x = 1;\ny = 2;");
    expect(focusedField()).toBe("parm-group");
  });

  it("leaves the field on Shift+Tab", async () => {
    const { field } = mount(wrangleGraph("a"), wrangleTypes, "/w");
    await userEvent.click(field("parm-snippet"));
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(focusedField()).toBe("flag-lock");
    expect(field<HTMLTextAreaElement>("parm-snippet").value).toBe("a");
  });
});

describe("Parameter panel: problems and changes from outside", () => {
  it("lists the host's problems and colours the parm they name", async () => {
    const { element, editorStore, field } = mount(knobsGraph(), parmTypes, "/knobs");
    expect(element.querySelector(".ln-panel-problems")).toBeNull();
    editorStore.setProblems([
      { type: "adapter", path: "/knobs", severity: "warning", message: "gain clips", parm: "gain" },
      { type: "adapter", path: "/knobs", severity: "error", message: "cook failed:\n  no frames" },
      { type: "adapter", path: "/src", severity: "error", message: "elsewhere" },
    ]);
    await expect.poll(() => element.querySelectorAll(".ln-panel-problem").length).toBe(2);
    const lines = [...element.querySelectorAll(".ln-panel-problem")];
    expect(lines.map((line) => line.textContent)).toEqual(["▲ gain clips", "● cook failed:\n  no frames"]);
    expect(lines.map((line) => line.classList.contains("ln-panel-warning"))).toEqual([true, false]);
    expect(field("parm-gain").closest("tr")?.classList.contains("ln-parm-warning")).toBe(true);
    expect(field("parm-title").closest("tr")?.className).not.toContain("ln-parm-");

    editorStore.setProblems([]);
    await expect.poll(() => element.querySelector(".ln-panel-problems")).toBeNull();
  });

  it("shows a value changed by an intent, and another node when the selection moves", async () => {
    const { element, editorStore, field } = mount(knobsGraph(), parmTypes, "/knobs");
    editorStore.dispatch({ type: "parm/edit", path: "/knobs", parm: "title", input: "from a script" });
    await expect.poll(() => field("parm-title").value).toBe("from a script");
    editorStore.dispatch({ type: "selection/set", nodes: ["/src"] });
    await expect.poll(() => element.querySelector(".ln-panel-title")?.textContent).toBe("src");
    editorStore.dispatch({ type: "selection/set", nodes: [] });
    await expect.poll(() => element.querySelector(".ln-panel-empty")).not.toBeNull();
  });

  it("steps a slider with an arrow key: the parm drag starts, sets the value and ends, one undo entry", async () => {
    const { editorStore, field, node } = mount(knobsGraph(), parmTypes, "/knobs");
    field("slider-count").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(node("/knobs")?.parms["count"]).toBe(4);
    expect(editorStore.getGesture()).toBeNull();
    await expect.poll(() => field("parm-count").value).toBe("4");
    expect(focusedField()).toBe("slider-count");
    expect(editorStore.undo()).toBe(true);
    expect(node("/knobs")?.parms["count"]).toBe(3);
    expect(editorStore.canUndo()).toBe(false);
  });
});

describe("Parameter panel: long labels and help", () => {
  const longLabel = "Geometry to process with the wrangle, read with @opinput1_name";
  const types: NodeTypeRegistry = createRegistry([
    { type: "test::source::v1", inputs: [], outputs: [{ type: "geo" }], parms: [] },
    {
      type: "test::wrangle::v1",
      inputs: [
        { accepts: ["geo"], label: longLabel },
        { accepts: ["geo"], label: "Geometry", help: "What the snippet runs over." },
      ],
      outputs: [],
      minInputs: 0,
      parms: [{ name: "snippet", label: "Snippet", type: "string", default: "" }],
    },
  ]);
  const graph: Graph = { nodes: { "/w": { type: "test::wrangle::v1", parms: { snippet: "" }, flags: { display: true } } }, wires: [] };

  function labelCell(element: HTMLElement, text: string): HTMLTableCellElement {
    const cells = Array.from(element.querySelectorAll<HTMLTableCellElement>("td.ln-parm-label"));
    const found = cells.find((cell) => cell.textContent === text);
    if (found === undefined) throw new Error(`no label ${text}`);
    return found;
  }

  it("cuts a label longer than the column with an ellipsis, its full text the tooltip", () => {
    const { element } = mount(graph, types, "/w");
    const cell = labelCell(element, longLabel);
    const text = cell.querySelector<HTMLElement>(".ln-parm-label-text");
    expect(text).not.toBeNull();
    expect(text!.scrollWidth).toBeGreaterThan(text!.clientWidth);
    expect(getComputedStyle(text!).textOverflow).toBe("ellipsis");
    expect(cell.getBoundingClientRect().width).toBeLessThan(200);
    expect(cell.title).toBe(longLabel);
  });

  it("shows an input's help as the tooltip under its label, the label marked", () => {
    const { element } = mount(graph, types, "/w");
    const cell = labelCell(element, "Geometry");
    expect(cell.title).toBe("Geometry\nWhat the snippet runs over.");
    expect(cell.classList.contains("ln-has-help")).toBe(true);
    expect(labelCell(element, "Snippet").classList.contains("ln-has-help")).toBe(false);
  });
});

describe("Parameter panel: a button parm", () => {
  it("is a button with its label and help, on a row whose label cell is empty", () => {
    const { field } = mount(cacheGraph(), parmTypes, "/cache1");
    const button = field<HTMLButtonElement>("parm-save");
    expect(button.tagName).toBe("BUTTON");
    expect(button.textContent).toBe("Save to Cache");
    expect(button.title).toBe("Stores what comes in, in the host's memory.");
    expect(button.closest("tr")?.cells[0]?.textContent).toBe("");
  });

  it("tells the host on a click, changing no graph and leaving no undo entry", async () => {
    const presses: ParmPress[] = [];
    const { field, editorStore, node } = mount(cacheGraph(), parmTypes, "/cache1", presses);
    const before = editorStore.getGraph();
    await userEvent.click(field("parm-save"));
    expect(presses).toEqual([{ path: "/cache1", parm: "save" }]);
    expect(editorStore.getGraph()).toBe(before);
    expect(editorStore.canUndo()).toBe(false);
    expect(node("/cache1")?.parms).toEqual({ file: "cache.bin" });
  });

  it("is reached with Tab and pressed with Enter and Space", async () => {
    const presses: ParmPress[] = [];
    const { field } = mount(cacheGraph(), parmTypes, "/cache1", presses);
    field("parm-file").focus();
    await userEvent.keyboard("{Tab}");
    expect(focusedField()).toBe("parm-save");
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(presses).toEqual([
      { path: "/cache1", parm: "save" },
      { path: "/cache1", parm: "save" },
    ]);
  });

  it("after an edit, commits the edit and still delivers the press", async () => {
    const presses: ParmPress[] = [];
    const { field, node } = mount(cacheGraph(), parmTypes, "/cache1", presses);
    await typeInto(field("parm-file"), "other.bin");
    await userEvent.click(field("parm-save"));
    expect(node("/cache1")?.parms["file"]).toBe("other.bin");
    expect(presses).toEqual([{ path: "/cache1", parm: "save" }]);
  });
});

/** A node with a group pattern (toggle menu) and an attribute name (replace menu). */
const blastTypes: NodeTypeRegistry = createRegistry([
  {
    type: "test::blast::v1",
    inputs: [],
    outputs: [],
    parms: [
      { name: "group", label: "Group", type: "string", default: "", menu: "toggle" },
      { name: "attrib", label: "Attribute", type: "string", default: "", menu: "replace" },
    ],
  },
]);

function blastGraph(group: string): Graph {
  return { nodes: { "/blast1": { type: "test::blast::v1", parms: { group, attrib: "" }, flags: { display: true } } }, wires: [] };
}

/** The open host menu's rows, as their text. */
function menuRows(): string[] {
  return [...document.querySelectorAll(".ln-parm-menu .ln-parm-menu-item")].map((row) => row.textContent ?? "");
}

function menuRow(token: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`.ln-parm-menu [data-token="${token}"]`);
  if (row === null) throw new Error(`no menu row ${token}`);
  return row;
}

describe("Parameter panel: a string parm with a host menu (ADR 0027)", () => {
  const groups: ParmMenuItems = (_path, parm) =>
    parm === "group" ? [{ token: "top" }, { token: "bottom" }, { token: "sides", label: "Side faces" }] : [{ token: "Cd" }, { token: "N" }];

  it("asks the host for the choices when the menu opens, for that node and parm", async () => {
    const asked: string[] = [];
    const { field } = mount(blastGraph("top"), blastTypes, "/blast1", [], (path, parm) => {
      asked.push(`${path} ${parm}`);
      return groups(path, parm);
    });
    expect(asked).toEqual([]);
    await userEvent.click(field("menu-group"));
    expect(asked).toEqual(["/blast1 group"]);
    // A check on the tokens the text holds.
    expect(menuRows()).toEqual(["✓top", "bottom", "Side faces"]);
  });

  it("adds a picked choice to the text, then removes it, one undo entry each", async () => {
    const { field, node, editorStore } = mount(blastGraph("top"), blastTypes, "/blast1", [], groups);
    await userEvent.click(field("menu-group"));
    await userEvent.click(menuRow("bottom"));
    expect(document.querySelector(".ln-parm-menu")).toBeNull();
    expect(node("/blast1")?.parms["group"]).toBe("top bottom");
    await expect.poll(() => field("parm-group").value).toBe("top bottom");

    await userEvent.click(field("menu-group"));
    await userEvent.click(menuRow("top"));
    expect(node("/blast1")?.parms["group"]).toBe("bottom");
    editorStore.undo();
    expect(node("/blast1")?.parms["group"]).toBe("top bottom");
    editorStore.undo();
    expect(node("/blast1")?.parms["group"]).toBe("top");
  });

  it("replaces the text in replace mode", async () => {
    const { field, node } = mount(blastGraph(""), blastTypes, "/blast1", [], groups);
    await typeInto(field("parm-attrib"), "P");
    await userEvent.click(field("menu-attrib"));
    // Leaving the field committed what was typed first.
    expect(node("/blast1")?.parms["attrib"]).toBe("P");
    await userEvent.click(menuRow("N"));
    expect(node("/blast1")?.parms["attrib"]).toBe("N");
  });

  it("toggles on the text a field being left has just committed", async () => {
    const { field, node } = mount(blastGraph("top"), blastTypes, "/blast1", [], groups);
    await typeInto(field("parm-group"), "sides");
    await userEvent.click(field("menu-group"));
    expect(menuRows()).toEqual(["top", "bottom", "✓Side faces"]);
    await userEvent.click(menuRow("top"));
    expect(node("/blast1")?.parms["group"]).toBe("sides top");
  });

  it("is picked from with the arrows and Enter, and gives the keyboard back to the button", async () => {
    const { field, node } = mount(blastGraph(""), blastTypes, "/blast1", [], groups);
    field("menu-group").focus();
    await userEvent.keyboard("{Enter}");
    expect(menuRows()).toHaveLength(3);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(node("/blast1")?.parms["group"]).toBe("bottom");
    await nextTasks();
    expect(focusedField()).toBe("menu-group");
  });

  it("closes on Escape, a press elsewhere and a second click on its button, changing nothing", async () => {
    const { field, editorStore } = mount(blastGraph("top"), blastTypes, "/blast1", [], groups);
    const before = editorStore.getGraph();
    await userEvent.click(field("menu-group"));
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".ln-parm-menu")).toBeNull();

    await userEvent.click(field("menu-group"));
    await userEvent.click(field("parm-attrib"));
    expect(document.querySelector(".ln-parm-menu")).toBeNull();

    await userEvent.click(field("menu-group"));
    await userEvent.click(field("menu-group"));
    expect(document.querySelector(".ln-parm-menu")).toBeNull();
    expect(editorStore.getGraph()).toBe(before);
  });

  it("stays open through a redraw, as when the host's cook ends, and still picks", async () => {
    const { field, node, editorStore, element } = mount(blastGraph("top"), blastTypes, "/blast1", [], groups);
    await userEvent.click(field("menu-group"));
    editorStore.setProblems([{ type: "adapter", path: "/blast1", severity: "warning", message: "cooked" }]);
    await expect.poll(() => element.querySelector(".ln-panel-problem")?.textContent).toContain("cooked");
    expect(menuRows()).toHaveLength(3);
    await userEvent.click(menuRow("sides"));
    expect(node("/blast1")?.parms["group"]).toBe("top sides");
  });

  it("closes when the panel moves to another node", async () => {
    const graph = blastGraph("top");
    const two: Graph = { nodes: { ...graph.nodes, "/blast2": { type: "test::blast::v1", parms: { group: "", attrib: "" }, flags: {} } }, wires: [] };
    const { field, editorStore } = mount(two, blastTypes, "/blast1", [], groups);
    await userEvent.click(field("menu-group"));
    editorStore.dispatch({ type: "selection/set", nodes: ["/blast2"] });
    await expect.poll(() => document.querySelector(".ln-parm-menu")).toBeNull();
  });

  it("shows a greyed row when the host has nothing to offer", async () => {
    const { field, editorStore } = mount(blastGraph("top"), blastTypes, "/blast1", [], () => []);
    const before = editorStore.getGraph();
    await userEvent.click(field("menu-group"));
    expect(menuRows()).toEqual(["nothing to pick"]);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(editorStore.getGraph()).toBe(before);
  });

  it("draws no menu button without the host's choices", () => {
    const { element } = mount(blastGraph("top"), blastTypes, "/blast1");
    expect(element.querySelector(".ln-parm-menu-button")).toBeNull();
  });
});

/** `/box1` and `/t1`, two knob boxes side by side; `/t1` is shown. */
function twoKnobs(t1: Record<string, unknown> = {}): Graph {
  const base = knobsGraph();
  const knobs = base.nodes["/knobs"];
  if (knobs === undefined) throw new Error("fixture");
  return {
    nodes: {
      "/box1": { ...knobs, parms: { ...knobs.parms, gain: 2, title: "box" }, flags: {} },
      "/t1": { ...knobs, parms: { ...knobs.parms, ...(t1 as Record<string, never>) }, flags: { display: true } },
    },
    wires: [],
  };
}

function contextRows(): { action: string; enabled: boolean }[] {
  return [...document.querySelectorAll<HTMLElement>(".ln-parm-context-menu .ln-parm-menu-item")].map((row) => ({
    action: row.dataset["action"] ?? "",
    enabled: !row.classList.contains("ln-disabled"),
  }));
}

async function pickFromContextMenu(field: HTMLElement, action: string): Promise<void> {
  await userEvent.click(field, { button: "right" });
  const row = document.querySelector<HTMLElement>(`.ln-parm-context-menu [data-action="${action}"]`);
  if (row === null) throw new Error(`no row ${action}`);
  await userEvent.click(row);
}

describe("Parameter panel: typing expressions (#251)", () => {
  it("stores text that is not a number in a float field as an expression, and a number as a plain value; undo restores both", async () => {
    const { field, node, editorStore } = mount(twoKnobs(), parmTypes, "/t1");
    await typeInto(field("parm-gain"), "(ch ../box1/gain) * 2");
    await userEvent.keyboard("{Enter}");
    expect(node("/t1")?.parms["gain"]).toEqual({ expr: "(ch ../box1/gain) * 2" });
    await expect.poll(() => field("parm-gain").classList.contains("ln-expression")).toBe(true);
    expect(field("parm-gain").value).toBe("(ch ../box1/gain) * 2");

    await typeInto(field("parm-gain"), "3");
    await userEvent.keyboard("{Enter}");
    expect(node("/t1")?.parms["gain"]).toBe(3);
    await expect.poll(() => field("parm-gain").classList.contains("ln-expression")).toBe(false);

    editorStore.undo();
    expect(node("/t1")?.parms["gain"]).toEqual({ expr: "(ch ../box1/gain) * 2" });
    editorStore.undo();
    expect(node("/t1")?.parms["gain"]).toBe(0.5);
    editorStore.redo();
    expect(node("/t1")?.parms["gain"]).toEqual({ expr: "(ch ../box1/gain) * 2" });
  });

  it("reads a string wholly in backticks as an expression and shows it so", async () => {
    const { field, node } = mount(twoKnobs(), parmTypes, "/t1");
    await typeInto(field("parm-title"), "`(ch ../box1/title)`");
    await userEvent.keyboard("{Enter}");
    expect(node("/t1")?.parms["title"]).toEqual({ expr: "(ch ../box1/title)" });
    await expect.poll(() => field("parm-title").value).toBe("`(ch ../box1/title)`");
  });

  it("puts back what the parm holds on Escape", async () => {
    const { field, node } = mount(twoKnobs({ gain: { expr: "(ch ../box1/gain)" } }), parmTypes, "/t1");
    await typeInto(field("parm-gain"), "half typed");
    await userEvent.keyboard("{Escape}");
    expect(field("parm-gain").value).toBe("(ch ../box1/gain)");
    await userEvent.tab();
    await nextTasks();
    expect(node("/t1")?.parms["gain"]).toEqual({ expr: "(ch ../box1/gain)" });
  });

  it("opens a text field on a toggle with Alt+E, and goes back to the box when left unchanged", async () => {
    const { field, node } = mount(twoKnobs(), parmTypes, "/t1");
    field("parm-loop").focus();
    await userEvent.keyboard("{Alt>}e{/Alt}");
    await expect.poll(() => field("parm-loop").type).toBe("text");
    expect(focusedField()).toBe("parm-loop");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => field("parm-loop").type).toBe("checkbox");

    field("parm-loop").focus();
    await userEvent.keyboard("{Alt>}e{/Alt}");
    await expect.poll(() => field("parm-loop").type).toBe("text");
    field("parm-loop").select();
    await userEvent.keyboard("(ch ../box1/loop){Enter}");
    expect(node("/t1")?.parms["loop"]).toEqual({ expr: "(ch ../box1/loop)" });
    await expect.poll(() => field("parm-loop").classList.contains("ln-expression")).toBe(true);
  });

  it("shows a broken reference on the field", async () => {
    const { field } = mount(twoKnobs({ gain: { expr: "(ch ../gone/gain)" } }), parmTypes, "/t1");
    await expect.poll(() => field("parm-gain").classList.contains("ln-field-error")).toBe(true);
    expect(field("parm-gain").title).toContain("/gone");
  });
});

describe("Parameter panel: the parm context menu (#251)", () => {
  it("copies a parm and pastes a relative reference to it into another node's parm", async () => {
    const { field, node, editorStore, element } = mount(twoKnobs(), parmTypes, "/t1");
    editorStore.dispatch({ type: "selection/set", nodes: ["/box1"] });
    await expect.poll(() => element.querySelector(".ln-panel-title")?.textContent).toBe("box1");
    await pickFromContextMenu(field("parm-gain"), "copy");
    expect(editorStore.getCopiedParm()).toEqual({ node: "/box1", parm: "gain" });

    editorStore.dispatch({ type: "selection/set", nodes: ["/t1"] });
    await expect.poll(() => element.querySelector(".ln-panel-title")?.textContent).toBe("t1");
    await pickFromContextMenu(field("parm-count"), "paste-relative");
    expect(node("/t1")?.parms["count"]).toEqual({ expr: "(ch ../box1/gain)" });

    // Renaming the referenced node rewrites the reference (ADR 0023).
    editorStore.dispatch({ type: "node/rename", path: "/box1", name: "box2" });
    expect(node("/t1")?.parms["count"]).toEqual({ expr: "(ch ../box2/gain)" });
  });

  it("greys the pastes while nothing is copied, and closes on Escape", async () => {
    const { field } = mount(twoKnobs(), parmTypes, "/t1");
    await userEvent.click(field("parm-gain"), { button: "right" });
    expect(contextRows()).toEqual([
      { action: "copy", enabled: true },
      { action: "paste-relative", enabled: false },
      { action: "paste-absolute", enabled: false },
      { action: "paste-value", enabled: false },
      { action: "revert", enabled: false },
    ]);
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".ln-parm-context-menu")).toBeNull();
  });

  it("deletes an expression, keeping the host's value of it, as one undo entry", async () => {
    const graph = twoKnobs({ gain: { expr: "(ch ../box1/gain) * 2" } });
    const element = document.createElement("div");
    document.body.append(element);
    const store = createStore({ graph, types: parmTypes });
    const editorStore = createEditorStore({ store, types: parmTypes });
    editorStore.dispatch({ type: "selection/set", nodes: ["/t1"] });
    const panel = mountParmPanel({ element, editorStore, evaluateParm: () => 4 });
    cleanups.push(() => {
      panel.destroy();
      editorStore.destroy();
      element.remove();
    });
    const gain = element.querySelector<HTMLInputElement>('[data-field="parm-gain"]');
    if (gain === null) throw new Error("no gain field");
    await pickFromContextMenu(gain, "delete-expression");
    expect(store.getGraph().nodes["/t1"]?.parms["gain"]).toBe(4);
    editorStore.undo();
    expect(store.getGraph().nodes["/t1"]?.parms["gain"]).toEqual({ expr: "(ch ../box1/gain) * 2" });
  });

  it("reverts to the default without a host value", async () => {
    const { field, node } = mount(twoKnobs({ gain: { expr: "(ch ../box1/gain)" }, title: "changed" }), parmTypes, "/t1");
    await pickFromContextMenu(field("parm-gain"), "delete-expression");
    expect(node("/t1")?.parms["gain"]).toBe(0.5);
    await nextTasks();
    await pickFromContextMenu(field("parm-title"), "revert");
    expect(node("/t1")?.parms["title"]).toBe("hello");
  });
});

/** The node picker's rows as `[name, pickable]`. */
function pickerRows(): [string, boolean][] {
  return [...document.querySelectorAll<HTMLElement>(".ln-node-picker [data-path]")].map((row) => [
    row.textContent ?? "",
    !row.classList.contains("ln-disabled"),
  ]);
}

const pickTypes: NodeTypeRegistry = createRegistry([
  { type: "test::end::v1", inputs: [], outputs: [], parms: [] },
  { type: "test::end::v2", inputs: [], outputs: [], parms: [] },
  { type: "core::subnet::v1", inputs: [], outputs: [], parms: [] },
  { type: "test::other::v1", inputs: [], outputs: [], parms: [] },
  {
    type: "test::begin::v1",
    inputs: [],
    outputs: [],
    parms: [{ name: "block", label: "Block End", type: "node", default: "", nodeTypes: ["test::end"] }],
  },
]);
const pickGraph: Graph = {
  nodes: {
    "/begin1": { type: "test::begin::v1", parms: { block: "" }, flags: { display: true } },
    "/end1": { type: "test::end::v1", parms: {}, flags: {} },
    "/net": { type: "core::subnet::v1", parms: {}, flags: {} },
    "/net/end2": { type: "test::end::v2", parms: {}, flags: { display: true } },
    "/net/other1": { type: "test::other::v1", parms: {}, flags: {} },
  },
  wires: [],
};

describe("Parameter panel: a node parm (ADR 0030)", () => {
  const linkTypes: NodeTypeRegistry = createRegistry([
    { type: "test::end::v1", inputs: [], outputs: [], parms: [] },
    {
      type: "test::begin::v1",
      inputs: [],
      outputs: [],
      parms: [{ name: "block", label: "Block Path", type: "node", default: "" }],
    },
  ]);
  const linkGraph: Graph = {
    nodes: {
      "/end1": { type: "test::end::v1", parms: {}, flags: {} },
      "/begin1": { type: "test::begin::v1", parms: { block: "" }, flags: { display: true } },
    },
    wires: [],
  };

  it("is a text field holding the path, set as typed; backticks make it an expression", async () => {
    const { field, node, editorStore } = mount(linkGraph, linkTypes, "/begin1");
    expect(field("parm-block").type).toBe("text");
    expect(field("parm-block").value).toBe("");

    await typeInto(field("parm-block"), "../end1");
    await userEvent.keyboard("{Enter}");
    expect(node("/begin1")?.parms["block"]).toBe("../end1");
    await expect.poll(() => field("parm-block").value).toBe("../end1");

    await typeInto(field("parm-block"), "`(ch ../end1/path)`");
    await userEvent.keyboard("{Enter}");
    expect(node("/begin1")?.parms["block"]).toEqual({ expr: "(ch ../end1/path)" });
    await expect.poll(() => field("parm-block").value).toBe("`(ch ../end1/path)`");

    editorStore.undo();
    expect(node("/begin1")?.parms["block"]).toBe("../end1");
  });

  it("picks a node from the searchable tree, writing its path from the holder as one undo entry (ADR 0038)", async () => {
    const { field, node, editorStore } = mount(pickGraph, pickTypes, "/begin1");
    await userEvent.click(field("pick-block"));
    // Only Block Ends are offered; the subnet leading to one is greyed.
    expect(pickerRows()).toEqual([
      ["end1", true],
      ["net", false],
      ["end2", true],
    ]);
    await userEvent.keyboard("end2");
    expect(pickerRows()).toEqual([
      ["net", false],
      ["end2", true],
    ]);
    await userEvent.keyboard("{Enter}");
    expect(document.querySelector(".ln-node-picker")).toBeNull();
    expect(node("/begin1")?.parms["block"]).toBe("../net/end2");
    await expect.poll(() => field("parm-block").value).toBe("../net/end2");
    expect(editorStore.undo()).toBe(true);
    expect(node("/begin1")?.parms["block"]).toBe("");
  });

  it("highlights the node the parm names, picks with a click and closes on Escape", async () => {
    const { field, node } = mount(pickGraph, pickTypes, "/begin1");
    await userEvent.click(field("pick-block"));
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".ln-node-picker")).toBeNull();
    expect(node("/begin1")?.parms["block"]).toBe("");

    await userEvent.click(field("pick-block"));
    const row = document.querySelector<HTMLElement>('.ln-node-picker [data-path="/end1"]');
    if (row === null) throw new Error("no row for /end1");
    await userEvent.click(row);
    expect(node("/begin1")?.parms["block"]).toBe("../end1");
    await nextTasks();
    await userEvent.click(field("pick-block"));
    expect(document.querySelector('.ln-node-picker .ln-highlight')?.getAttribute("data-path")).toBe("/end1");
    await userEvent.keyboard("{Escape}");
  });

  it("writes the path of a node dropped on the field from the network view", async () => {
    const { field, node } = mount(pickGraph, pickTypes, "/begin1");
    const target = field("parm-block").closest("[data-node-drop]");
    target?.dispatchEvent(new CustomEvent("ln-node-drop", { bubbles: true, detail: { path: "/net/end2" } }));
    expect(node("/begin1")?.parms["block"]).toBe("../net/end2");
  });

  it("shows the path a rename of its target rewrote", async () => {
    const { field, node, editorStore } = mount(
      { ...linkGraph, nodes: { ...linkGraph.nodes, "/begin1": { type: "test::begin::v1", parms: { block: "../end1" }, flags: { display: true } } } },
      linkTypes,
      "/begin1",
    );
    editorStore.dispatch({ type: "node/rename", path: "/end1", name: "loop_end" });
    expect(node("/begin1")?.parms["block"]).toBe("../loop_end");
    await expect.poll(() => field("parm-block").value).toBe("../loop_end");
  });
});

describe("Parameter panel: tuples and multiparms (ADR 0029)", () => {
  it("draws a tuple as fields side by side, each set alone", async () => {
    const { field, node, element } = mount(addGraph(), addTypes, "/add1");
    const tuple = element.querySelector(".ln-tuple");
    expect([...(tuple?.querySelectorAll("input") ?? [])].map((input) => input.dataset["field"])).toEqual(["parm-tx", "parm-ty", "parm-tz"]);
    await typeInto(field("parm-ty"), "2.5");
    await userEvent.keyboard("{Enter}");
    expect(node("/add1")?.parms["ty"]).toBe(2.5);
    await typeInto(field("parm-pt1z"), "(ch ../ref1/tx)");
    await userEvent.keyboard("{Enter}");
    expect(node("/add1")?.parms["pt1z"]).toEqual({ expr: "(ch ../ref1/tx)" });
    await expect.poll(() => field("parm-pt1z").classList.contains("ln-expression")).toBe(true);
  });

  it("adds an instance with +, and removes the last with −, one undo entry each", async () => {
    const { field, node, editorStore } = mount(addGraph(), addTypes, "/add1");
    await userEvent.click(field("count-add-points"));
    expect(node("/add1")?.parms).toMatchObject({ points: 3, usept3: true, pt3x: 0 });
    await expect.poll(() => field("parm-pt3y").value).toBe("0");
    await userEvent.click(field("count-remove-points"));
    expect(node("/add1")?.parms["points"]).toBe(2);
    editorStore.undo();
    expect(node("/add1")?.parms["points"]).toBe(3);
    editorStore.undo();
    expect(node("/add1")?.parms).toEqual(addGraph().nodes["/add1"]?.parms);
  });

  it("removes an instance from its head, renumbering the later ones and the references to them", async () => {
    const { field, node, element } = mount(addGraph(), addTypes, "/add1");
    await userEvent.click(field("instance-remove-points-1"));
    expect(node("/add1")?.parms).toMatchObject({ points: 1, usept1: false, pt1y: 2 });
    expect(node("/ref1")?.parms["note"]).toEqual({ expr: "(ch ../add1/pt1y)" });
    await expect.poll(() => element.querySelectorAll(".ln-instance-head").length).toBe(1);
    expect(field("parm-pt1y").value).toBe("2");
  });

  it("inserts an instance before another from its head", async () => {
    const { field, node } = mount(addGraph(), addTypes, "/add1");
    await userEvent.click(field("instance-insert-points-2"));
    expect(node("/add1")?.parms).toMatchObject({ points: 3, usept2: true, pt2y: 0, usept3: false, pt3y: 2 });
    expect(node("/ref1")?.parms["note"]).toEqual({ expr: "(ch ../add1/pt3y)" });
  });

  it("copies a tuple component and pastes a reference to it", async () => {
    const { field, node, editorStore, element } = mount(addGraph(), addTypes, "/add1");
    await pickFromContextMenu(field("parm-pt2y"), "copy");
    expect(editorStore.getCopiedParm()).toEqual({ node: "/add1", parm: "pt2y" });
    await pickFromContextMenu(field("parm-tx"), "paste-relative");
    expect(node("/add1")?.parms["tx"]).toEqual({ expr: "(ch pt2y)" });
    await expect.poll(() => element.querySelector('[data-field="parm-tx"]')?.classList.contains("ln-expression")).toBe(true);
  });
});

describe("Parameter panel: a locked range (ADR 0035)", () => {
  const lockedTypes = createRegistry([
    {
      type: "test::locked::v1",
      inputs: [],
      outputs: [],
      parms: [
        { name: "copies", type: "int", default: 0, range: [0, 10], lockMin: true },
        { name: "mix", type: "float", default: 0.5, range: [0, 1], lockMin: true, lockMax: true },
      ],
    },
  ]);
  const lockedGraph = (): Graph => ({
    nodes: { "/l": { type: "test::locked::v1", parms: { copies: 0, mix: 0.5 }, flags: { display: true } } },
    wires: [],
  });

  it("clamps a typed value to the locked end, leaving the soft end free", async () => {
    const { field, node } = mount(lockedGraph(), lockedTypes, "/l");
    await typeInto(field("parm-copies"), "-4");
    await userEvent.tab();
    await expect.poll(() => field("parm-copies").value).toBe("0");
    expect(node("/l")?.parms["copies"]).toBe(0);

    await typeInto(field("parm-copies"), "25");
    await userEvent.tab();
    await expect.poll(() => node("/l")?.parms["copies"]).toBe(25);

    await typeInto(field("parm-mix"), "1.5");
    await userEvent.tab();
    await expect.poll(() => field("parm-mix").value).toBe("1");
    expect(node("/l")?.parms["mix"]).toBe(1);
  });

  it("stores an expression as typed, unchecked", async () => {
    const { field, node } = mount(lockedGraph(), lockedTypes, "/l");
    await typeInto(field("parm-copies"), "-1 * 2");
    await userEvent.tab();
    await expect.poll(() => node("/l")?.parms["copies"]).toEqual({ expr: "-1 * 2" });
  });

  it("stops the slider at the locked end", async () => {
    const { editorStore, field, node } = mount(lockedGraph(), lockedTypes, "/l");
    field("slider-copies").focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(node("/l")?.parms["copies"]).toBe(0);
    expect(editorStore.canUndo()).toBe(false);
  });
});

describe("Parameter panel: a colour parm (ADR 0036)", () => {
  const colourTypes = createRegistry([
    {
      type: "test::colour::v1",
      inputs: [],
      outputs: [],
      parms: [{ name: "cd", label: "Colour", type: "color", default: 1, size: 4 }],
    },
  ]);
  const colourGraph = (): Graph => ({
    nodes: { "/c": { type: "test::colour::v1", parms: { cdr: 1, cdg: 0.5, cdb: 0, cda: 1 }, flags: { display: true } } },
    wires: [],
  });

  it("draws the components and a swatch of their colour", () => {
    const { field, element } = mount(colourGraph(), colourTypes, "/c");
    expect(["cdr", "cdg", "cdb", "cda"].map((name) => field(`parm-${name}`).value)).toEqual(["1", "0.5", "0", "1"]);
    expect(field("swatch-cd").type).toBe("color");
    expect(field("swatch-cd").value).toBe("#ff8000");
    expect(element.textContent).toContain("Colour");
  });

  it("sets red, green and blue from a pick as one undo entry, and follows a typed component", async () => {
    const { editorStore, field, node } = mount(colourGraph(), colourTypes, "/c");
    const swatch = field("swatch-cd");
    swatch.value = "#0000ff";
    swatch.dispatchEvent(new Event("change", { bubbles: true }));
    expect(node("/c")?.parms).toEqual({ cdr: 0, cdg: 0, cdb: 1, cda: 1 });
    await expect.poll(() => field("parm-cdr").value).toBe("0");
    expect(editorStore.undo()).toBe(true);
    expect(node("/c")?.parms).toEqual({ cdr: 1, cdg: 0.5, cdb: 0, cda: 1 });
    expect(editorStore.canUndo()).toBe(false);

    await typeInto(field("parm-cdb"), "1");
    await userEvent.tab();
    await expect.poll(() => field("swatch-cd").value).toBe("#ff80ff");
  });

  it("takes an expression in a component, as any tuple", async () => {
    const { field, node } = mount(colourGraph(), colourTypes, "/c");
    await typeInto(field("parm-cdg"), "(ch cdr) / 2");
    await userEvent.tab();
    await expect.poll(() => node("/c")?.parms["cdg"]).toEqual({ expr: "(ch cdr) / 2" });
  });
});

describe("Parameter panel: a file parm (ADR 0037)", () => {
  const fileTypes = createRegistry([
    {
      type: "test::file::v1",
      inputs: [],
      outputs: [],
      parms: [{ name: "file", label: "File", type: "string", default: "", file: true }],
    },
  ]);
  const fileGraph = (file: string | { expr: string }): Graph => ({
    nodes: { "/f": { type: "test::file::v1", parms: { file }, flags: { display: true } } },
    wires: [],
  });

  it("asks the host's chooser with what the parm holds, and stores the pick as one undo entry", async () => {
    const asked: FileChoiceRequest[] = [];
    const chooseFile: ChooseFile = (request) => {
      asked.push(request);
      return Promise.resolve("/media/b.mp4");
    };
    const { editorStore, field, node } = mount(fileGraph("a.mp4"), fileTypes, "/f", [], undefined, chooseFile);
    await userEvent.click(field("file-file"));
    expect(asked).toEqual([{ path: "/f", parm: "file", current: "a.mp4" }]);
    await expect.poll(() => node("/f")?.parms["file"]).toBe("/media/b.mp4");
    await expect.poll(() => field("parm-file").value).toBe("/media/b.mp4");
    expect(editorStore.undo()).toBe(true);
    expect(node("/f")?.parms["file"]).toBe("a.mp4");
    expect(editorStore.canUndo()).toBe(false);
  });

  it("changes nothing on a cancel, and stores a backticked pick as a literal path", async () => {
    let answer: string | null = null;
    const chooseFile: ChooseFile = () => Promise.resolve(answer);
    const { editorStore, field, node } = mount(fileGraph({ expr: "(ch ../a/file)" }), fileTypes, "/f", [], undefined, chooseFile);
    await userEvent.click(field("file-file"));
    await nextTasks();
    expect(editorStore.canUndo()).toBe(false);

    answer = "`odd`.mp4`";
    await userEvent.click(field("file-file"));
    await expect.poll(() => node("/f")?.parms["file"]).toBe("`odd`.mp4`");
  });

  it("is a plain text field without the host's chooser", () => {
    const { element, field } = mount(fileGraph("a.mp4"), fileTypes, "/f");
    expect(field("parm-file").value).toBe("a.mp4");
    expect(element.querySelector('[data-field="file-file"]')).toBeNull();
  });
});

describe("Parameter panel: folders (ADR 0040)", () => {
  /** Whether the panel holds a control with this `data-field`. */
  function has(element: HTMLElement, name: string): boolean {
    return element.querySelector(`[data-field="${name}"]`) !== null;
  }

  it("shows the open tab's parms only, and another tab's on a click", async () => {
    const { element, field } = mount(mountainGraph(), folderTypes, "/m1");
    expect(field("folder-noise").getAttribute("aria-selected")).toBe("true");
    expect(has(element, "parm-height")).toBe(true);
    expect(has(element, "folder-detail")).toBe(false);
    expect(has(element, "parm-seed")).toBe(true);
    await userEvent.click(field("folder-movement"));
    await expect.poll(() => has(element, "folder-detail")).toBe(true);
    expect(has(element, "parm-height")).toBe(false);
    expect(field("folder-movement").getAttribute("aria-selected")).toBe("true");
    // The focus stays on the tab clicked, through the redraw.
    expect(focusedField()).toBe("folder-movement");
  });

  it("opens and closes a collapsible folder, which starts closed when its template says so", async () => {
    const { element, field } = mount(mountainGraph(), folderTypes, "/m1");
    await userEvent.click(field("folder-movement"));
    await expect.poll(() => has(element, "folder-detail")).toBe(true);
    expect(field("folder-detail").getAttribute("aria-expanded")).toBe("false");
    expect(has(element, "parm-octaves")).toBe(false);
    await userEvent.click(field("folder-detail"));
    await expect.poll(() => has(element, "parm-octaves")).toBe(true);
    await userEvent.click(field("folder-detail"));
    await expect.poll(() => has(element, "parm-octaves")).toBe(false);
  });

  it("remembers the open tab per node type, not per node", async () => {
    const { element, editorStore, field } = mount(mountainGraph(), folderTypes, "/m1");
    await userEvent.click(field("folder-movement"));
    await expect.poll(() => has(element, "folder-detail")).toBe(true);
    editorStore.dispatch({ type: "selection/set", nodes: ["/o"] });
    await expect.poll(() => has(element, "parm-x")).toBe(true);
    editorStore.dispatch({ type: "selection/set", nodes: ["/m2"] });
    await expect.poll(() => has(element, "folder-detail")).toBe(true);
    expect(has(element, "parm-height")).toBe(false);
  });

  it("edits a parm inside a tab like any other, and an undo leaves the tab open", async () => {
    const { element, editorStore, field, node } = mount(mountainGraph(), folderTypes, "/m1");
    await userEvent.click(field("folder-movement"));
    await expect.poll(() => has(element, "parm-pt1")).toBe(true);
    await typeInto(field("parm-pt1"), "4");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => node("/m1")?.parms["pt1"]).toBe(4);
    editorStore.undo();
    await expect.poll(() => field("parm-pt1").value).toBe("0");
    expect(field("folder-movement").getAttribute("aria-selected")).toBe("true");
  });

  it("colours a closed tab holding a parm with a problem", async () => {
    const { editorStore, field } = mount(mountainGraph(), folderTypes, "/m1");
    editorStore.setProblems([{ type: "adapter", path: "/m1", severity: "error", message: "bad", parm: "octaves" }]);
    await expect.poll(() => field("folder-movement").classList.contains("ln-folder-error")).toBe(true);
    expect(field("folder-noise").classList.contains("ln-folder-error")).toBe(false);
  });
});

describe("Parameter panel: Disable When / Hide When (ADR 0041)", () => {
  function has(element: HTMLElement, name: string): boolean {
    return element.querySelector(`[data-field="${name}"]`) !== null;
  }

  it("enables and shows parms as the parms their conditions read change, values kept", async () => {
    const { element, field, node } = mount(conditionGraph(), conditionTypes, "/c");
    expect(field("parm-seed").disabled).toBe(true);
    expect(has(element, "parm-amp")).toBe(false);
    expect(has(element, "folder-extra")).toBe(false);
    expect(field<HTMLButtonElement>("parm-go").disabled).toBe(true);
    await userEvent.selectOptions(field<HTMLSelectElement>("parm-mode"), "noise");
    await expect.poll(() => field("parm-seed").disabled).toBe(false);
    expect(has(element, "folder-extra")).toBe(true);
    await userEvent.click(field("parm-rough"));
    await expect.poll(() => has(element, "parm-amp")).toBe(true);
    expect(field<HTMLButtonElement>("parm-go").disabled).toBe(false);
    expect(field("parm-tx").disabled).toBe(false);
    // Hiding keeps the value: amp still holds its own.
    expect(node("/c")?.parms["amp"]).toBe(1);
  });

  it("disables an instance's parm by its own toggle", async () => {
    const { field } = mount(conditionGraph(), conditionTypes, "/c");
    await userEvent.click(field("parm-use2"));
    await expect.poll(() => field("parm-pt2").disabled).toBe(true);
    expect(field("parm-pt1").disabled).toBe(false);
  });

  it("offers only Copy Parameter on a disabled parm", async () => {
    const { field } = mount(conditionGraph(), conditionTypes, "/c");
    await userEvent.click(field("parm-seed").closest("tr") ?? field("parm-seed"), { button: "right" });
    const rows = [...document.querySelectorAll<HTMLElement>(".ln-parm-context-menu [data-action]")];
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.filter((row) => row.getAttribute("aria-disabled") !== "true").map((row) => row.dataset["action"])).toEqual(["copy"]);
    await userEvent.keyboard("{Escape}");
  });
});

describe("Parameter panel: ramps (ADR 0042)", () => {
  /** A pointer event at a point of `svg` in unit space (x across, y down), sent to `target`. */
  function pointer(type: string, target: EventTarget, svg: Element, x: number, y: number): void {
    const rect = svg.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 1, isPrimary: true };
    target.dispatchEvent(new PointerEvent(type, { ...init, clientX: rect.left + x * rect.width, clientY: rect.top + y * rect.height }));
  }

  function handle(svg: Element, index: number): Element {
    const found = svg.querySelector(`[data-key="${String(index)}"]`);
    if (found === null) throw new Error(`no key ${String(index)}`);
    return found;
  }

  it("draws a handle per key and shows the selected key's fields", async () => {
    const { element, field } = mount(rampGraph(), rampTypes, "/r");
    const svg = field<HTMLElement>("ramp-width");
    expect(svg.querySelectorAll("[data-key]")).toHaveLength(2);
    expect(element.querySelector('[data-field="parm-width1pos"]')).not.toBeNull();
    expect(element.querySelector('[data-field="parm-width2pos"]')).toBeNull();
    await userEvent.click(field<HTMLButtonElement>("ramp-width-next"));
    await expect.poll(() => element.querySelector('[data-field="parm-width2pos"]') !== null).toBe(true);
    // A colour ramp's key shows its colour tuple with a swatch.
    expect(element.querySelector('[data-field="parm-tint1cr"]')).not.toBeNull();
  });

  it("drags a key live as one history entry, and undo puts it back", async () => {
    const { editorStore, field, node } = mount(rampGraph(), rampTypes, "/r");
    const svg = field<HTMLElement>("ramp-width");
    pointer("pointerdown", handle(svg, 1), svg, 0, 1);
    pointer("pointermove", document, svg, 0.25, 0.5);
    expect(node("/r")?.parms["width1pos"]).toBeCloseTo(0.25, 2);
    pointer("pointermove", document, svg, 0.5, 0.5);
    pointer("pointerup", document, svg, 0.5, 0.5);
    await expect.poll(() => editorStore.getGesture()).toBeNull();
    expect(node("/r")?.parms["width1pos"]).toBeCloseTo(0.5, 2);
    expect(node("/r")?.parms["width1value"]).toBeCloseTo(0.5, 1);
    editorStore.undo();
    expect(node("/r")?.parms["width1pos"]).toBe(0);
    expect(node("/r")?.parms["width1value"]).toBe(0);
    expect(editorStore.canUndo()).toBe(false);
  });

  it("drags a colour key along the strip only", async () => {
    const { editorStore, field, node } = mount(rampGraph(), rampTypes, "/r");
    const svg = field<HTMLElement>("ramp-tint");
    pointer("pointerdown", handle(svg, 2), svg, 1, 0.8);
    pointer("pointermove", document, svg, 0.75, 0);
    pointer("pointerup", document, svg, 0.75, 0);
    await expect.poll(() => editorStore.getGesture()).toBeNull();
    expect(node("/r")?.parms["tint2pos"]).toBeCloseTo(0.75, 2);
    expect(node("/r")?.parms["tint2cr"]).toBe(1);
  });

  it("adds a key where the empty editor is pressed, selected, as one entry", async () => {
    const { editorStore, element, field, node } = mount(rampGraph(), rampTypes, "/r");
    const svg = field<HTMLElement>("ramp-width");
    pointer("pointerdown", svg, svg, 0.5, 0.2);
    pointer("pointerup", svg, svg, 0.5, 0.2);
    await expect.poll(() => node("/r")?.parms["width"]).toBe(3);
    expect(node("/r")?.parms["width3pos"]).toBeCloseTo(0.5, 2);
    await expect.poll(() => element.querySelector('[data-field="parm-width3pos"]') !== null).toBe(true);
    editorStore.undo();
    expect(node("/r")?.parms["width"]).toBe(2);
  });

  it("removes the selected key with Delete, never the last one", async () => {
    const { field, node } = mount(rampGraph(), rampTypes, "/r");
    field<HTMLElement>("ramp-width").focus();
    await userEvent.keyboard("{Delete}");
    await expect.poll(() => node("/r")?.parms["width"]).toBe(1);
    // The key that was second is now the first.
    expect(node("/r")?.parms["width1pos"]).toBe(1);
    await expect.poll(() => field<HTMLButtonElement>("ramp-width-remove").disabled).toBe(true);
    field<HTMLElement>("ramp-width").focus();
    await userEvent.keyboard("{Delete}");
    await nextTasks();
    expect(node("/r")?.parms["width"]).toBe(1);
  });
});
