import { saveGraph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { EDITOR_SECTION_VERSION, EMPTY_EDITOR_DATA, saveEditorSection } from "./editor-section.js";
import { loadSceneFile, saveSceneFile } from "./scene-file.js";
import { sceneEditorData, sceneGraph } from "./test/scene-fixtures.js";
import { subnetTypes } from "./test/subnet-fixtures.js";

describe("saveSceneFile", () => {
  it("writes the graph exactly as core saves it, next to the editor section", () => {
    const file = saveSceneFile(sceneGraph(), sceneEditorData());
    expect(Object.keys(file)).toEqual(["graph", "editor"]);
    expect(file.graph).toEqual(saveGraph(sceneGraph()));
    expect(file.editor).toEqual(saveEditorSection(sceneEditorData(), sceneGraph()));
  });
});

describe("loadSceneFile", () => {
  it("round-trips a scene with subnets, boxes, notes and per-network views through JSON text", () => {
    const text = JSON.stringify(saveSceneFile(sceneGraph(), sceneEditorData()));
    expect(loadSceneFile(text, subnetTypes)).toEqual({ ok: true, graph: sceneGraph(), editor: sceneEditorData() });
  });

  it("saves the same text after a load (save → load → save is stable)", () => {
    const text = JSON.stringify(saveSceneFile(sceneGraph(), sceneEditorData()));
    const loaded = loadSceneFile(text, subnetTypes);
    if (!loaded.ok) throw new Error("did not load");
    expect(JSON.stringify(saveSceneFile(loaded.graph, loaded.editor))).toBe(text);
  });

  it("loads a bare format v1 graph with empty editor data, so it is laid out automatically", () => {
    const bare = saveGraph(sceneGraph());
    expect(loadSceneFile(bare, subnetTypes)).toEqual({ ok: true, graph: sceneGraph(), editor: EMPTY_EDITOR_DATA });
    expect(loadSceneFile(JSON.stringify(bare), subnetTypes)).toEqual({ ok: true, graph: sceneGraph(), editor: EMPTY_EDITOR_DATA });
  });

  it("loads a scene without an editor section as a bare graph", () => {
    expect(loadSceneFile({ graph: saveGraph(sceneGraph()) }, subnetTypes)).toEqual({
      ok: true,
      graph: sceneGraph(),
      editor: EMPTY_EDITOR_DATA,
    });
  });

  it("reports an unknown editor version as an error that keeps the graph", () => {
    const file = { graph: saveGraph(sceneGraph()), editor: { ...saveEditorSection(sceneEditorData(), sceneGraph()), version: 99 } };
    expect(loadSceneFile(file, subnetTypes)).toEqual({
      ok: false,
      failed: "editor",
      error: { type: "newer-version", version: 99 },
      graph: sceneGraph(),
      editor: EMPTY_EDITOR_DATA,
    });
  });

  it("migrates the playground's version 2 editor state inside a scene", () => {
    const v2 = {
      format: "lovely-nodes-playground-editor",
      version: 2,
      network: "/sub1",
      views: { "/": { x: 1, y: 2, scale: 1 } },
      positions: { "/src1": { x: 5, y: 6 } },
    };
    expect(loadSceneFile({ graph: saveGraph(sceneGraph()), editor: v2 }, subnetTypes)).toEqual({
      ok: true,
      graph: sceneGraph(),
      editor: { layout: { "/src1": { x: 5, y: 6 } }, boxes: {}, appearance: {}, navigation: { network: "/sub1", views: { "/": { x: 1, y: 2, scale: 1 } } } },
    });
  });

  it("fits the editor data to the loaded graph", () => {
    const section = { ...saveEditorSection(sceneEditorData(), sceneGraph()), network: "/gone", positions: { "/gone1": { x: 1, y: 1 } } };
    const loaded = loadSceneFile({ graph: saveGraph(sceneGraph()), editor: section }, subnetTypes);
    expect(loaded.ok && loaded.editor.layout).toEqual({});
    expect(loaded.ok && loaded.editor.navigation.network).toBe("/");
  });

  it("fails with core's errors when the graph does not load", () => {
    const editor = { version: EDITOR_SECTION_VERSION };
    expect(loadSceneFile({ graph: { format: "other" }, editor }, subnetTypes)).toEqual({
      ok: false,
      failed: "graph",
      errors: [{ type: "wrong-format" }],
    });
    expect(loadSceneFile("not json", subnetTypes)).toEqual({ ok: false, failed: "graph", errors: [{ type: "not-json" }] });
    expect(loadSceneFile({ something: 1 }, subnetTypes)).toEqual({ ok: false, failed: "graph", errors: [{ type: "wrong-format" }] });
  });
});
