import { applyTransaction, emptyGraph, saveGraph, type Graph } from "@lovely-nodes/core";
import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";
import { EMPTY_EDITOR_DATA, saveSceneFile, type EditorData } from "@lovely-nodes/editor";
import { describe, expect, it } from "vitest";
import {
  LEGACY_EDITOR_KEY,
  LEGACY_GRAPH_KEY,
  SCENE_KEY,
  asksForSave,
  persistSession,
  readStored,
  restoreSession,
  sceneFileText,
  writeStored,
  type KeyValueStorage,
} from "./persistence.js";

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwingStorage: KeyValueStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

function chain(): Graph {
  const result = applyTransaction(
    emptyGraph(),
    [
      { type: "node/create", nodeType: "ffmpeg::testsrc::v1", parent: "/", name: "testsrc1" },
      { type: "node/create", nodeType: "ffmpeg::hflip::v1", parent: "/", name: "hflip1" },
      { type: "wire/connect", from: { node: "/testsrc1", output: 0 }, to: { node: "/hflip1", input: 0 } },
      { type: "flag/set", path: "/hflip1", flag: "bypass", value: true },
    ],
    ffmpegTypes,
  );
  if (!result.ok) throw new Error(result.error.type);
  return result.graph;
}

const sample = (): Graph => emptyGraph();
const editorData: EditorData = {
  layout: { "/testsrc1": { x: 0, y: 0 }, "/hflip1": { x: 0, y: 90 } },
  boxes: {
    "/": {
      boxes: { box1: { rect: { x: -20, y: -42, width: 190, height: 170 }, title: "Chain", colour: "#3f6690", collapsed: false } },
      notes: { note1: { rect: { x: 200, y: 0, width: 200, height: 100 }, text: "hello", colour: "#e9d870", collapsed: false, box: null } },
      members: { "/hflip1": "box1", "/testsrc1": "box1" },
    },
  },
  appearance: { "/hflip1": { colour: "#35587f" } },
  navigation: { network: "/", views: { "/": { x: 30, y: 40, scale: 0.8 } } },
};

describe("readStored / writeStored", () => {
  it("read and write through the storage", () => {
    const storage = memoryStorage();
    expect(writeStored(storage, "k", "v")).toBe(true);
    expect(readStored(storage, "k")).toBe("v");
    expect(readStored(storage, "missing")).toBeNull();
  });

  it("swallow storage errors", () => {
    expect(readStored(throwingStorage, "k")).toBeNull();
    expect(writeStored(throwingStorage, "k", "v")).toBe(false);
  });

  it("treat absent storage as empty and refusing", () => {
    expect(readStored(null, "k")).toBeNull();
    expect(writeStored(null, "k", "v")).toBe(false);
  });
});

describe("sceneFileText", () => {
  it("is the scene file as indented JSON with a final newline", () => {
    expect(sceneFileText(chain(), editorData)).toBe(`${JSON.stringify(saveSceneFile(chain(), editorData), null, 2)}\n`);
  });
});

describe("persistSession / restoreSession", () => {
  it("round-trips the graph, positions, boxes, notes and navigation as one scene file", () => {
    const storage = memoryStorage();
    const graph = chain();
    expect(persistSession(storage, graph, editorData)).toBe(true);
    expect(Object.keys(storage.data)).toEqual([SCENE_KEY]);

    const restored = restoreSession(storage, ffmpegTypes, sample);
    expect(restored).toEqual({ graph, editor: editorData, notice: null });
  });

  it("stores the graph as format v1 JSON inside the scene", () => {
    const storage = memoryStorage();
    persistSession(storage, chain(), EMPTY_EDITOR_DATA);
    const stored: unknown = JSON.parse(storage.data[SCENE_KEY] ?? "");
    expect(stored).toMatchObject({ graph: saveGraph(chain()) });
  });

  it("starts from the fallback when nothing is stored", () => {
    const fallback = chain();
    const restored = restoreSession(memoryStorage(), ffmpegTypes, () => fallback);
    expect(restored).toEqual({ graph: fallback, editor: EMPTY_EDITOR_DATA, notice: null });
  });

  it("starts from the fallback when storage throws", () => {
    const restored = restoreSession(throwingStorage, ffmpegTypes, sample);
    expect(restored.graph).toEqual(emptyGraph());
    expect(restored.notice).toBeNull();
  });

  it("reports a stored graph that no longer loads, and ignores its editor data", () => {
    const scene = { graph: { format: "something-else" }, editor: saveSceneFile(chain(), editorData).editor };
    const restored = restoreSession(memoryStorage({ [SCENE_KEY]: JSON.stringify(scene) }), ffmpegTypes, sample);
    expect(restored.graph).toEqual(emptyGraph());
    expect(restored.editor).toEqual(EMPTY_EDITOR_DATA);
    expect(restored.notice).toMatch(/could not be loaded/);
  });

  it("keeps the graph, laid out afresh, when the editor section has an unknown version", () => {
    const scene = { graph: saveGraph(chain()), editor: { ...saveSceneFile(chain(), editorData).editor, version: 99 } };
    const restored = restoreSession(memoryStorage({ [SCENE_KEY]: JSON.stringify(scene) }), ffmpegTypes, sample);
    expect(restored.graph).toEqual(chain());
    expect(restored.editor).toEqual(EMPTY_EDITOR_DATA);
    expect(restored.notice).toMatch(/version 99 is newer/);
  });

  it("restores a session stored under the two legacy keys, migrating the version 2 editor state", () => {
    const storage = memoryStorage({
      [LEGACY_GRAPH_KEY]: JSON.stringify(saveGraph(chain())),
      [LEGACY_EDITOR_KEY]: JSON.stringify({
        format: "lovely-nodes-playground-editor",
        version: 2,
        network: "/subnet1/inner",
        views: { "/": { x: 1, y: 2, scale: 1 }, "/subnet1": { x: 3, y: 4, scale: 1 } },
        positions: { "/testsrc1": { x: 5, y: 6 }, "/gone1": { x: 0, y: 0 } },
      }),
    });
    expect(restoreSession(storage, ffmpegTypes, sample)).toEqual({
      graph: chain(),
      editor: { layout: { "/testsrc1": { x: 5, y: 6 } }, boxes: {}, appearance: {}, navigation: { network: "/", views: { "/": { x: 1, y: 2, scale: 1 } } } },
      notice: null,
    });
  });

  it("keeps a legacy graph when its editor state is missing or not JSON", () => {
    const graph = JSON.stringify(saveGraph(chain()));
    for (const storage of [memoryStorage({ [LEGACY_GRAPH_KEY]: graph }), memoryStorage({ [LEGACY_GRAPH_KEY]: graph, [LEGACY_EDITOR_KEY]: "{oops" })]) {
      expect(restoreSession(storage, ffmpegTypes, sample)).toEqual({ graph: chain(), editor: EMPTY_EDITOR_DATA, notice: null });
    }
  });

  it("prefers the scene key over the legacy keys", () => {
    const storage = memoryStorage({ [LEGACY_GRAPH_KEY]: '{"format":"something-else"}' });
    persistSession(storage, chain(), editorData);
    expect(restoreSession(storage, ffmpegTypes, sample).graph).toEqual(chain());
  });

  it("reports a failed write", () => {
    expect(persistSession(throwingStorage, chain(), EMPTY_EDITOR_DATA)).toBe(false);
  });
});

describe("asksForSave", () => {
  it("saves on a graph change and on a change of the editor data", () => {
    expect(asksForSave([{ type: "flag:changed", path: "/a", flag: "display", value: true }])).toBe(true);
    expect(asksForSave([{ type: "graph:replaced" }])).toBe(true);
    expect(asksForSave([{ type: "layout:changed", paths: ["/a"] }])).toBe(true);
    expect(asksForSave([{ type: "boxes:changed", networks: ["/"] }])).toBe(true);
    expect(asksForSave([{ type: "appearance:changed", paths: ["/a"] }])).toBe(true);
    expect(asksForSave([{ type: "network:changed", network: "/sub1" }, { type: "selection:changed" }])).toBe(true);
    expect(asksForSave([{ type: "view:changed" }])).toBe(true);
  });

  it("does not save a change of only the selection or of what is open", () => {
    expect(asksForSave([{ type: "selection:changed" }])).toBe(false);
    expect(asksForSave([{ type: "overlay:changed" }])).toBe(false);
    expect(asksForSave([{ type: "selection:changed" }, { type: "overlay:changed" }])).toBe(false);
    expect(asksForSave([])).toBe(false);
  });
});
