import { emptyGraph, saveGraph } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA } from "@lovely-nodes/editor";
import { describe, expect, it } from "vitest";
import { nodeTypes } from "../adapter/index.js";
import { initialGraph } from "./initialGraph.js";
import { openScene, sceneFileName, sceneText, startingScene } from "./sceneFile.js";

describe("sceneText and openScene", () => {
  it("round-trips the graph", () => {
    const graph = initialGraph(nodeTypes);
    const opened = openScene(sceneText(graph, EMPTY_EDITOR_DATA), nodeTypes);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(saveGraph(opened.graph)).toEqual(saveGraph(graph));
    expect(opened.notices).toEqual([]);
  });

  it("opens a bare graph in core's format", () => {
    const graph = initialGraph(nodeTypes);
    const opened = openScene(JSON.stringify(saveGraph(graph)), nodeTypes);
    expect(opened.ok).toBe(true);
    if (opened.ok) expect(saveGraph(opened.graph)).toEqual(saveGraph(graph));
  });

  it("refuses text that is not JSON", () => {
    const opened = openScene("{ nope", nodeTypes);
    expect(opened).toEqual({ ok: false, notices: [{ severity: "error", text: "The file is not a scene: it is not JSON." }] });
  });

  it("refuses JSON that is not a graph, saying why", () => {
    const opened = openScene(JSON.stringify({ hello: 1 }), nodeTypes);
    expect(opened.ok).toBe(false);
    expect(opened.notices[0]?.severity).toBe("error");
    expect(opened.notices[0]?.text).toMatch(/^The scene could not be opened: /);
  });

  it("opens the graph with a warning when the editor section is from a newer version", () => {
    const graph = initialGraph(nodeTypes);
    const file = JSON.parse(sceneText(graph, EMPTY_EDITOR_DATA)) as { editor: { version: number } };
    file.editor.version = 999;
    const opened = openScene(JSON.stringify(file), nodeTypes);
    expect(opened.ok).toBe(true);
    expect(opened.notices).toEqual([
      { severity: "warning", text: "The node layout could not be read (it was saved by a newer version (999)); nodes were laid out anew." },
    ]);
  });
});

describe("startingScene", () => {
  it("restores the autosaved scene", () => {
    const saved = sceneText(initialGraph(nodeTypes), EMPTY_EDITOR_DATA);
    const scene = startingScene(saved, nodeTypes, emptyGraph);
    expect(saveGraph(scene.graph)).toEqual(saveGraph(initialGraph(nodeTypes)));
    expect(scene.notices).toEqual([]);
  });

  it("starts the fallback when nothing was saved", () => {
    const scene = startingScene(null, nodeTypes, () => initialGraph(nodeTypes));
    expect(saveGraph(scene.graph)).toEqual(saveGraph(initialGraph(nodeTypes)));
    expect(scene.notices).toEqual([]);
  });

  it("starts the fallback with a warning when the saved scene is broken", () => {
    const scene = startingScene("{ broken", nodeTypes, emptyGraph);
    expect(saveGraph(scene.graph)).toEqual(saveGraph(emptyGraph()));
    expect(scene.notices.map((notice) => notice.severity)).toEqual(["warning", "error"]);
  });
});

describe("sceneFileName", () => {
  it("names an unnamed scene untitled", () => {
    expect(sceneFileName(undefined)).toBe("untitled.123dini.json");
    expect(sceneFileName(" ")).toBe("untitled.123dini.json");
  });

  it("keeps the name a scene was opened under", () => {
    expect(sceneFileName("house.123dini.json")).toBe("house.123dini.json");
    expect(sceneFileName("house")).toBe("house.123dini.json");
  });
});
