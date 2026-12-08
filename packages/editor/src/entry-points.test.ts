import * as main from "@lovely-nodes/editor";
import * as internals from "@lovely-nodes/editor/internals";
import { describe, expect, it } from "vitest";

describe("entry points (ADR 0019, Public API)", () => {
  it("the main entry gives the assembly, the building blocks, options, scene file load and save, the fragment and the texts", () => {
    expect(Object.keys(main).sort()).toEqual([
      "DEFAULT_KEYMAP",
      "DEFAULT_SHAKE",
      "EDITOR_SECTION_VERSION",
      "EMPTY_EDITOR_DATA",
      "copyFragment",
      "createEditorStore",
      "describePlanError",
      "describeProblem",
      "fragmentText",
      "loadSceneFile",
      "mountEditor",
      "mountNetworkView",
      "mountParmPanel",
      "parseEditorSection",
      "parseFragment",
      "saveEditorSection",
      "saveSceneFile",
    ]);
  });

  it("the main entry gives the types a host writes, the node tool among them (ADR 0030)", () => {
    // Types leave no runtime key: tsc checks this one resolves from the main entry.
    const tool: main.NodeTool = { name: "forloop", label: "For Loop", fragment: { graph: { nodes: {}, wires: [] }, positions: {} } };
    const fragment: main.Fragment = tool.fragment;
    expect(fragment.positions).toEqual({});
    const nodeIcon: main.NodeIcon = () => null;
    expect(nodeIcon("flip")).toBeNull();
  });

  it("the planners, gesture steps, scene and drawing are only in /internals", () => {
    const pure = [
      "intentStep",
      "pointerStep",
      "parmDragStep",
      "pointerDown",
      "pointerMove",
      "pointerUp",
      "collapseSelection",
      "pasteFragment",
      "deleteSelectionCommands",
      "dropOntoWireCommands",
      "followEvents",
      "diffEditorStates",
      "scene",
      "editorScene",
      "createSceneDrawer",
      "hitTest",
    ];
    for (const name of pure) {
      expect(Object.keys(main)).not.toContain(name);
      expect(Object.keys(internals)).toContain(name);
    }
  });

  it("/internals repeats nothing the main entry gives", () => {
    const repeated = Object.keys(internals).filter((name) => name in main);
    expect(repeated).toEqual([]);
  });
});
