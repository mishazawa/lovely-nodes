import { applyTransaction, emptyGraph, saveGraph, type Graph } from "@lovely-nodes/core";
import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";
import { describe, expect, it } from "vitest";
import { saveEditorState } from "./editor-state.js";
import {
  EDITOR_STATE_KEY,
  GRAPH_KEY,
  persistSession,
  readStored,
  restoreSession,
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
const view = { network: "/", x: 30, y: 40, scale: 0.8 };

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

describe("persistSession / restoreSession", () => {
  it("round-trips the graph, positions and view under two keys", () => {
    const storage = memoryStorage();
    const graph = chain();
    const layout = { "/testsrc1": { x: 0, y: 0 }, "/hflip1": { x: 0, y: 90 } };
    expect(persistSession(storage, graph, { layout, view })).toBe(true);
    expect(Object.keys(storage.data).sort()).toEqual([EDITOR_STATE_KEY, GRAPH_KEY].sort());

    const restored = restoreSession(storage, ffmpegTypes, sample);
    expect(restored.graph).toEqual(graph);
    expect(restored.editor).toEqual({ layout, view });
    expect(restored.notice).toBeNull();
  });

  it("stores the graph as format v1 JSON", () => {
    const storage = memoryStorage();
    persistSession(storage, chain(), { layout: {}, view: null });
    expect(JSON.parse(storage.data[GRAPH_KEY] ?? "")).toEqual(saveGraph(chain()));
  });

  it("starts from the fallback when nothing is stored", () => {
    const fallback = chain();
    const restored = restoreSession(memoryStorage(), ffmpegTypes, () => fallback);
    expect(restored).toEqual({ graph: fallback, editor: { layout: {}, view: null }, notice: null });
  });

  it("starts from the fallback when storage throws", () => {
    const restored = restoreSession(throwingStorage, ffmpegTypes, sample);
    expect(restored.graph).toEqual(emptyGraph());
    expect(restored.notice).toBeNull();
  });

  it("reports a stored graph that no longer loads, and ignores its positions", () => {
    const storage = memoryStorage({
      [GRAPH_KEY]: '{"format":"something-else"}',
      [EDITOR_STATE_KEY]: JSON.stringify(saveEditorState({ layout: { "/a1": { x: 1, y: 1 } }, view }, chain())),
    });
    const restored = restoreSession(storage, ffmpegTypes, sample);
    expect(restored.graph).toEqual(emptyGraph());
    expect(restored.editor).toEqual({ layout: {}, view: null });
    expect(restored.notice).toMatch(/could not be loaded/);
  });

  it("keeps the graph when the editor state is missing or broken", () => {
    const storage = memoryStorage({ [GRAPH_KEY]: JSON.stringify(saveGraph(chain())), [EDITOR_STATE_KEY]: "{oops" });
    const restored = restoreSession(storage, ffmpegTypes, sample);
    expect(restored.graph).toEqual(chain());
    expect(restored.editor).toEqual({ layout: {}, view: null });
  });

  it("drops a stored view of a network that is not in the graph", () => {
    const storage = memoryStorage();
    persistSession(storage, chain(), { layout: {}, view: { ...view, network: "/subnet1" } });
    expect(restoreSession(storage, ffmpegTypes, sample).editor.view).toBeNull();
  });

  it("reports a failed write", () => {
    expect(persistSession(throwingStorage, chain(), { layout: {}, view: null })).toBe(false);
  });
});
