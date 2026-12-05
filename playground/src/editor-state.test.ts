import { applyTransaction, emptyGraph, type Graph } from "@lovely-nodes/core";
import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";
import { describe, expect, it } from "vitest";
import { EDITOR_STATE_FORMAT, EDITOR_STATE_VERSION, loadEditorState, saveEditorState } from "./editor-state.js";

function twoNodes(): Graph {
  const result = applyTransaction(
    emptyGraph(),
    [
      { type: "node/create", nodeType: "ffmpeg::testsrc::v1", parent: "/", name: "testsrc1" },
      { type: "node/create", nodeType: "ffmpeg::hflip::v1", parent: "/", name: "hflip1" },
    ],
    ffmpegTypes,
  );
  if (!result.ok) throw new Error(result.error.type);
  return result.graph;
}

const view = { network: "/", x: 120, y: -40, scale: 1.25 };

describe("saveEditorState", () => {
  it("writes a marked, versioned document with the view and positions", () => {
    const layout = { "/testsrc1": { x: 0, y: 0 }, "/hflip1": { x: 10, y: 80 } };
    expect(saveEditorState({ layout, view }, twoNodes())).toEqual({
      format: EDITOR_STATE_FORMAT,
      version: EDITOR_STATE_VERSION,
      view,
      positions: { "/hflip1": { x: 10, y: 80 }, "/testsrc1": { x: 0, y: 0 } },
    });
  });

  it("drops positions of nodes that are not in the graph", () => {
    const layout = { "/testsrc1": { x: 0, y: 0 }, "/deleted1": { x: 5, y: 5 } };
    expect(saveEditorState({ layout, view: null }, twoNodes()).positions).toEqual({ "/testsrc1": { x: 0, y: 0 } });
  });

  it("keeps positions sorted by path so the stored text is stable", () => {
    const layout = { "/testsrc1": { x: 0, y: 0 }, "/hflip1": { x: 1, y: 1 } };
    expect(Object.keys(saveEditorState({ layout, view }, twoNodes()).positions)).toEqual(["/hflip1", "/testsrc1"]);
  });
});

describe("loadEditorState", () => {
  it("round-trips a saved document through JSON text", () => {
    const state = { layout: { "/testsrc1": { x: -3.5, y: 20 }, "/hflip1": { x: 7, y: 90 } }, view };
    const text = JSON.stringify(saveEditorState(state, twoNodes()));
    expect(loadEditorState(text)).toEqual(state);
  });

  it("accepts an already parsed value", () => {
    const document = saveEditorState({ layout: {}, view }, twoNodes());
    expect(loadEditorState(document)).toEqual({ layout: {}, view });
  });

  it("returns null for anything that is not an editor-state document", () => {
    expect(loadEditorState(null)).toBeNull();
    expect(loadEditorState("not json")).toBeNull();
    expect(loadEditorState("[]")).toBeNull();
    expect(loadEditorState({ format: "something-else", version: 1, positions: {}, view: null })).toBeNull();
    expect(loadEditorState({ format: EDITOR_STATE_FORMAT, version: 2, positions: {}, view: null })).toBeNull();
  });

  it("drops broken positions and keeps the good ones", () => {
    const state = loadEditorState({
      format: EDITOR_STATE_FORMAT,
      version: EDITOR_STATE_VERSION,
      view,
      positions: {
        "/good1": { x: 1, y: 2 },
        "/text1": { x: "1", y: 2 },
        "/nan1": { x: Number.NaN, y: 2 },
        "/missing1": { x: 1 },
        "/null1": null,
        "relative1": { x: 1, y: 2 },
      },
    });
    expect(state).toEqual({ layout: { "/good1": { x: 1, y: 2 } }, view });
  });

  it("treats missing positions as an empty layout", () => {
    expect(loadEditorState({ format: EDITOR_STATE_FORMAT, version: EDITOR_STATE_VERSION, view })).toEqual({
      layout: {},
      view,
    });
  });

  it("turns a broken view into null so the network view frames", () => {
    const base = { format: EDITOR_STATE_FORMAT, version: EDITOR_STATE_VERSION, positions: {} };
    const broken = [
      null,
      { network: "/", x: 0, y: 0 },
      { network: "net", x: 0, y: 0, scale: 1 },
      { network: "/", x: "0", y: 0, scale: 1 },
      { network: "/", x: 0, y: 0, scale: 0 },
      { network: "/", x: 0, y: 0, scale: 1000 },
    ];
    for (const bad of broken) expect(loadEditorState({ ...base, view: bad })?.view).toBeNull();
  });
});
