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

const navigation = { network: "/", views: { "/": { x: 120, y: -40, scale: 1.25 } } };
const fresh = { network: "/", views: {} };

describe("saveEditorState", () => {
  it("writes a marked, versioned document with the navigation and positions", () => {
    const layout = { "/testsrc1": { x: 0, y: 0 }, "/hflip1": { x: 10, y: 80 } };
    expect(saveEditorState({ layout, navigation }, twoNodes())).toEqual({
      format: EDITOR_STATE_FORMAT,
      version: EDITOR_STATE_VERSION,
      network: "/",
      views: navigation.views,
      positions: { "/hflip1": { x: 10, y: 80 }, "/testsrc1": { x: 0, y: 0 } },
    });
  });

  it("drops positions of nodes and views of networks that are not in the graph", () => {
    const layout = { "/testsrc1": { x: 0, y: 0 }, "/deleted1": { x: 5, y: 5 } };
    const stale = { network: "/gone/deeper", views: { ...navigation.views, "/gone": { x: 1, y: 1, scale: 1 } } };
    const saved = saveEditorState({ layout, navigation: stale }, twoNodes());
    expect(saved.positions).toEqual({ "/testsrc1": { x: 0, y: 0 } });
    expect(saved.views).toEqual(navigation.views);
    expect(saved.network).toBe("/");
  });

  it("keeps positions sorted by path so the stored text is stable", () => {
    const layout = { "/testsrc1": { x: 0, y: 0 }, "/hflip1": { x: 1, y: 1 } };
    expect(Object.keys(saveEditorState({ layout, navigation }, twoNodes()).positions)).toEqual(["/hflip1", "/testsrc1"]);
  });
});

describe("loadEditorState", () => {
  it("round-trips a saved document through JSON text", () => {
    const state = { layout: { "/testsrc1": { x: -3.5, y: 20 }, "/hflip1": { x: 7, y: 90 } }, navigation };
    const text = JSON.stringify(saveEditorState(state, twoNodes()));
    expect(loadEditorState(text)).toEqual(state);
  });

  it("accepts an already parsed value", () => {
    const document = saveEditorState({ layout: {}, navigation }, twoNodes());
    expect(loadEditorState(document)).toEqual({ layout: {}, navigation });
  });

  it("loads a version 1 document: its one view becomes the view of its network", () => {
    const v1 = { format: EDITOR_STATE_FORMAT, version: 1, view: { network: "/sub", x: 1, y: 2, scale: 1.5 }, positions: {} };
    expect(loadEditorState(v1)).toEqual({
      layout: {},
      navigation: { network: "/sub", views: { "/sub": { x: 1, y: 2, scale: 1.5 } } },
    });
    expect(loadEditorState({ ...v1, view: null })).toEqual({ layout: {}, navigation: fresh });
  });

  it("returns null for anything that is not an editor-state document", () => {
    expect(loadEditorState(null)).toBeNull();
    expect(loadEditorState("not json")).toBeNull();
    expect(loadEditorState("[]")).toBeNull();
    expect(loadEditorState({ format: "something-else", version: 2, positions: {}, views: {} })).toBeNull();
    expect(loadEditorState({ format: EDITOR_STATE_FORMAT, version: 3, positions: {}, views: {} })).toBeNull();
  });

  it("drops broken positions and keeps the good ones", () => {
    const state = loadEditorState({
      format: EDITOR_STATE_FORMAT,
      version: EDITOR_STATE_VERSION,
      network: "/",
      views: navigation.views,
      positions: {
        "/good1": { x: 1, y: 2 },
        "/text1": { x: "1", y: 2 },
        "/nan1": { x: Number.NaN, y: 2 },
        "/missing1": { x: 1 },
        "/null1": null,
        "relative1": { x: 1, y: 2 },
      },
    });
    expect(state).toEqual({ layout: { "/good1": { x: 1, y: 2 } }, navigation });
  });

  it("treats missing positions as an empty layout and a missing network as the root", () => {
    expect(loadEditorState({ format: EDITOR_STATE_FORMAT, version: EDITOR_STATE_VERSION, views: navigation.views })).toEqual({
      layout: {},
      navigation,
    });
  });

  it("drops broken views so those networks are framed", () => {
    const base = { format: EDITOR_STATE_FORMAT, version: EDITOR_STATE_VERSION, network: "/", positions: {} };
    const views = {
      "/": { x: 0, y: 0, scale: 1 },
      "/a": null,
      "/b": { x: 0, y: 0 },
      net: { x: 0, y: 0, scale: 1 },
      "/c": { x: "0", y: 0, scale: 1 },
      "/d": { x: 0, y: 0, scale: 0 },
      "/e": { x: 0, y: 0, scale: 1000 },
    };
    expect(loadEditorState({ ...base, views })?.navigation.views).toEqual({ "/": { x: 0, y: 0, scale: 1 } });
  });
});
