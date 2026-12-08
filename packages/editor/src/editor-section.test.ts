import { describe, expect, it } from "vitest";
import {
  EDITOR_SECTION_MIGRATIONS,
  EDITOR_SECTION_VERSION,
  EMPTY_EDITOR_DATA,
  fitEditorData,
  parseEditorSection,
  saveEditorSection,
} from "./editor-section.js";
import { sceneEditorData, sceneGraph } from "./test/scene-fixtures.js";

const box = { rect: { x: 0, y: 0, width: 100, height: 80 }, title: "B", colour: "#5b6573", collapsed: false };

describe("saveEditorSection", () => {
  it("writes the current version, navigation, positions and boxes and notes", () => {
    const section = saveEditorSection(sceneEditorData(), sceneGraph());
    expect(section.version).toBe(EDITOR_SECTION_VERSION);
    expect(section.network).toBe("/sub1");
    expect(section.views).toEqual(sceneEditorData().navigation.views);
    expect(section.positions).toEqual(sceneEditorData().layout);
    expect(section.boxes).toEqual(sceneEditorData().boxes);
    expect(section.appearance).toEqual(sceneEditorData().appearance);
  });

  it("sorts keys so the saved text is stable", () => {
    const section = saveEditorSection(sceneEditorData(), sceneGraph());
    expect(Object.keys(section.positions)).toEqual(["/src1", "/sub1", "/sub1/f1", "/sub1/in1"]);
    expect(Object.keys(section.boxes["/"]?.notes ?? {})).toEqual(["note1", "note2"]);
  });

  it("drops what is not in the graph: positions, views, boxes of gone networks, memberships of gone nodes", () => {
    const data = sceneEditorData();
    const stale = {
      layout: { ...data.layout, "/deleted1": { x: 1, y: 1 } },
      boxes: {
        ...data.boxes,
        "/gone": { boxes: { box1: box }, notes: {}, members: {} },
        "/": { ...data.boxes["/"]!, members: { ...data.boxes["/"]!.members, "/deleted1": "box1" } },
      },
      appearance: { ...data.appearance, "/deleted1": { colour: "#7a3b3b" } },
      navigation: { network: "/sub1/f1", views: { ...data.navigation.views, "/gone": { x: 0, y: 0, scale: 1 } } },
    };
    expect(saveEditorSection(stale, sceneGraph())).toEqual(saveEditorSection(data, sceneGraph()));
  });
});

describe("parseEditorSection", () => {
  it("round-trips a saved section through JSON text", () => {
    const text = JSON.stringify(saveEditorSection(sceneEditorData(), sceneGraph()));
    expect(parseEditorSection(JSON.parse(text))).toEqual({ ok: true, data: sceneEditorData() });
  });

  it("migrates the playground's version 2 editor state: no boxes or notes", () => {
    const v2 = {
      format: "lovely-nodes-playground-editor",
      version: 2,
      network: "/sub1",
      views: { "/sub1": { x: 1, y: 2, scale: 1.5 } },
      positions: { "/src1": { x: 3, y: 4 } },
    };
    expect(parseEditorSection(v2)).toEqual({
      ok: true,
      data: { layout: { "/src1": { x: 3, y: 4 } }, boxes: {}, appearance: {}, navigation: { network: "/sub1", views: { "/sub1": { x: 1, y: 2, scale: 1.5 } } } },
    });
  });

  it("migrates version 1: its one view becomes the view of its network", () => {
    const v1 = { format: "lovely-nodes-playground-editor", version: 1, view: { network: "/sub1", x: 1, y: 2, scale: 1.5 }, positions: {} };
    expect(parseEditorSection(v1)).toEqual({
      ok: true,
      data: { layout: {}, boxes: {}, appearance: {}, navigation: { network: "/sub1", views: { "/sub1": { x: 1, y: 2, scale: 1.5 } } } },
    });
    expect(parseEditorSection({ ...v1, view: null })).toEqual({ ok: true, data: EMPTY_EDITOR_DATA });
  });

  it("has one migration per older version", () => {
    expect(EDITOR_SECTION_MIGRATIONS).toHaveLength(EDITOR_SECTION_VERSION - 1);
  });

  it("is an error for a newer, missing or invalid version, or a non-object", () => {
    expect(parseEditorSection({ version: EDITOR_SECTION_VERSION + 1 })).toEqual({
      ok: false,
      error: { type: "newer-version", version: EDITOR_SECTION_VERSION + 1 },
    });
    expect(parseEditorSection({ positions: {} })).toEqual({ ok: false, error: { type: "unknown-version" } });
    expect(parseEditorSection({ version: 0 })).toEqual({ ok: false, error: { type: "unknown-version" } });
    expect(parseEditorSection({ version: "3" })).toEqual({ ok: false, error: { type: "unknown-version" } });
    expect(parseEditorSection([])).toEqual({ ok: false, error: { type: "not-an-object" } });
    expect(parseEditorSection(null)).toEqual({ ok: false, error: { type: "not-an-object" } });
  });

  it("treats missing parts as empty and a missing network as the root", () => {
    expect(parseEditorSection({ version: EDITOR_SECTION_VERSION })).toEqual({ ok: true, data: EMPTY_EDITOR_DATA });
  });

  it("drops broken positions and views and keeps the good ones", () => {
    const result = parseEditorSection({
      version: EDITOR_SECTION_VERSION,
      network: 7,
      views: { "/": { x: 0, y: 0, scale: 1 }, "/a": null, net: { x: 0, y: 0, scale: 1 }, "/d": { x: 0, y: 0, scale: 0 } },
      positions: { "/good1": { x: 1, y: 2 }, "/text1": { x: "1", y: 2 }, "/nan1": { x: Number.NaN, y: 2 }, relative1: { x: 1, y: 2 } },
    });
    expect(result).toEqual({
      ok: true,
      data: { layout: { "/good1": { x: 1, y: 2 } }, boxes: {}, appearance: {}, navigation: { network: "/", views: { "/": { x: 0, y: 0, scale: 1 } } } },
    });
  });

  it("reads node colours, dropping an entry that is not an object, has no colour string or a path that is not absolute (ADR 0033)", () => {
    const result = parseEditorSection({
      version: EDITOR_SECTION_VERSION,
      appearance: { "/a1": { colour: "#35587f" }, "/b1": { colour: 3 }, "/c1": null, "/d1": { colour: "" }, relative: { colour: "#fff" } },
    });
    expect(result).toEqual({ ok: true, data: { ...EMPTY_EDITOR_DATA, appearance: { "/a1": { colour: "#35587f" } } } });
  });

  it("reads node shapes, dropping one it does not know and keeping the entry's colour (ADR 0034)", () => {
    const result = parseEditorSection({
      version: EDITOR_SECTION_VERSION,
      appearance: { "/a1": { shape: "pill" }, "/b1": { shape: "star" }, "/c1": { colour: "#35587f", shape: 2 }, "/d1": { colour: "#7a3b3b", shape: "arrow-down" } },
    });
    expect(result).toEqual({
      ok: true,
      data: { ...EMPTY_EDITOR_DATA, appearance: { "/a1": { shape: "pill" }, "/c1": { colour: "#35587f" }, "/d1": { colour: "#7a3b3b", shape: "arrow-down" } } },
    });
  });

  it("writes an appearance's fields in a fixed order, colour then shape", () => {
    const data = { ...sceneEditorData(), appearance: { "/src1": { shape: "pill" as const, colour: "#35587f" } } };
    const section = saveEditorSection(data, sceneGraph());
    expect(JSON.stringify(section.appearance)).toBe('{"/src1":{"colour":"#35587f","shape":"pill"}}');
  });

  it("migrates version 3: no node colours", () => {
    const v3 = { version: 3, network: "/", views: {}, positions: { "/src1": { x: 3, y: 4 } }, boxes: {} };
    expect(parseEditorSection(v3)).toEqual({ ok: true, data: { ...EMPTY_EDITOR_DATA, layout: { "/src1": { x: 3, y: 4 } } } });
  });

  it("drops broken boxes and notes, and clears links to a box that is not there", () => {
    const result = parseEditorSection({
      version: EDITOR_SECTION_VERSION,
      boxes: {
        "/": {
          boxes: { box1: box, box2: { ...box, rect: { x: 0, y: 0, width: -1, height: 1 } }, box3: { ...box, title: 3 } },
          notes: {
            note1: { rect: box.rect, text: "t", colour: "#fff", collapsed: false, box: "box2" },
            note2: { rect: box.rect, text: 5, colour: "#fff", collapsed: false, box: null },
          },
          members: { "/a1": "box1", "/b1": "box3", relative: "box1" },
        },
        "/empty": { boxes: { box1: null }, notes: {}, members: {} },
        notanetwork: { boxes: { box1: box }, notes: {}, members: {} },
      },
    });
    expect(result).toEqual({
      ok: true,
      data: {
        ...EMPTY_EDITOR_DATA,
        boxes: {
          "/": {
            boxes: { box1: box },
            notes: { note1: { rect: box.rect, text: "t", colour: "#fff", collapsed: false, box: null } },
            members: { "/a1": "box1" },
          },
        },
      },
    });
  });
});

describe("fitEditorData", () => {
  it("leaves data that fits the graph as it is", () => {
    expect(fitEditorData(sceneEditorData(), sceneGraph())).toEqual(sceneEditorData());
  });

  it("goes up from a current network that is gone", () => {
    const data = { ...sceneEditorData(), navigation: { network: "/sub1/nested/deeper", views: {} } };
    expect(fitEditorData(data, sceneGraph()).navigation.network).toBe("/sub1");
  });
});
