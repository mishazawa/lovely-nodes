import { validate, type Graph, type NodeTypeRegistry } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { problemMark } from "./draw-look.js";
import type { Layout } from "./layout.js";
import { EMPTY_SELECTION, scene, type Scene } from "./scene.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";
import { FLAG_TOOLTIPS, hoverAt, hoverKey, hoveredNode, tooltipAt } from "./view-hover.js";
import { initialView } from "./view.js";

function sceneOf(graph: Graph, layout: Layout): Scene {
  return scene({ graph, types, layout, view: initialView(), selection: EMPTY_SELECTION, problems: validate(graph, types) });
}

// `/f` has its required input wired from `/src`; `/lonely` has it empty, a problem.
const graph = graphOf(
  { "/src": node("source"), "/f": node("filter"), "/lonely": node("filter") },
  [wire("/src", "/f")],
);
const layout: Layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/lonely": { x: 400, y: 100 } };
const drawn = sceneOf(graph, layout);

function find(path: string) {
  const found = drawn.nodes.find((each) => each.path === path);
  if (found === undefined) throw new Error(`no node ${path}`);
  return found;
}

describe("hover", () => {
  it("is the topmost hit region; a node lights up under its own parts too", () => {
    const f = find("/f");
    const port = f.inputs[0];
    const atPort = { x: port?.x ?? 0, y: port?.y ?? 0 };
    expect(hoverAt(drawn, atPort)).toMatchObject({ kind: "input", path: "/f", input: 0 });
    expect(hoveredNode(hoverAt(drawn, atPort))).toBe("/f");
    expect(hoveredNode(hoverAt(drawn, { x: f.box.x + 2, y: f.box.y + 15 }))).toBe("/f");
    expect(hoverAt(drawn, { x: -500, y: -500 })).toBeNull();
  });

  it("gives the same key to the same highlight, so a move inside it needs no redraw", () => {
    const f = find("/f");
    const a = hoverAt(drawn, { x: f.box.x + 60, y: f.box.y + 15 });
    const b = hoverAt(drawn, { x: f.box.x + 70, y: f.box.y + 12 });
    expect(hoverKey(a)).toBe(hoverKey(b));
    expect(hoverKey(a)).not.toBe(hoverKey(hoverAt(drawn, { x: f.box.x + 2, y: f.box.y + 15 })));
    expect(hoverKey(null)).toBe("");
  });
});

describe("tooltipAt", () => {
  it("names flags and ports", () => {
    const f = find("/f");
    expect(tooltipAt(drawn, { x: f.bypassFlag.x + 2, y: f.bypassFlag.y + 10 })).toBe(FLAG_TOOLTIPS.bypass);
    expect(tooltipAt(drawn, { x: f.displayFlag.x + 2, y: f.displayFlag.y + 10 })).toBe(FLAG_TOOLTIPS.display);
    expect(tooltipAt(drawn, { x: f.lockFlag.x + 2, y: f.lockFlag.y + 10 })).toBe(FLAG_TOOLTIPS.lock);
    expect(tooltipAt(drawn, { x: f.templateFlag.x + 2, y: f.templateFlag.y + 10 })).toBe(FLAG_TOOLTIPS.template);
    expect(tooltipAt(drawn, { x: f.templateFlag.x + 2, y: f.templateFlag.y + 10 }, { flags: false })).toBeNull();
    const input = f.inputs[0];
    const output = f.outputs[0];
    expect(tooltipAt(drawn, { x: input?.x ?? 0, y: input?.y ?? 0 })).toBe("input 0 (required)");
    expect(tooltipAt(drawn, { x: output?.x ?? 0, y: output?.y ?? 0 })).toBe("output 0");
  });

  it("puts a port's label before its number and its help on the next line", () => {
    const labelled: NodeTypeRegistry = {
      ...types,
      "test::comp::v1": {
        type: "test::comp::v1",
        inputs: [{ accepts: ["video"], label: "Main", help: "The picture underneath." }, { accepts: ["video"] }],
        multiInput: { accepts: ["video"], label: "Layers", help: "Laid over the main picture in order." },
        outputs: [{ type: "video", label: "Result", help: "The composite." }, { type: "video" }],
        minInputs: 1,
        parms: [],
      },
    };
    const comp = graphOf({ "/src": node("source"), "/c": node("comp") }, [wire("/src", "/c", 2), wire("/src", "/c", 3)]);
    const built = scene({
      graph: comp,
      types: labelled,
      layout: { "/src": { x: 0, y: 0 }, "/c": { x: 0, y: 100 } },
      view: initialView(),
      selection: EMPTY_SELECTION,
      problems: [],
    });
    const c = built.nodes.find((each) => each.path === "/c");
    if (c === undefined || c.multiInput === null) throw new Error("no /c");
    const at = (port: { x: number; y: number } | undefined) => tooltipAt(built, { x: port?.x ?? 0, y: port?.y ?? 0 });
    expect(at(c.inputs[0])).toBe("Main (input 0, required)\nThe picture underneath.");
    expect(at(c.inputs[1])).toBe("input 1");
    expect(at(c.inputs[3])).toBe("Layers (input 3)\nLaid over the main picture in order.");
    expect(at(c.outputs[0])).toBe("Result (output 0)\nThe composite.");
    expect(at(c.outputs[1])).toBe("output 1");
    const bar = c.multiInput.bar;
    expect(tooltipAt(built, { x: bar.x + 2, y: bar.y + bar.height / 2 })).toBe(
      "Layers (inputs 2+, 2 wired)\nLaid over the main picture in order.",
    );
  });

  it("lists a node's problems over its problem mark only", () => {
    const lonely = find("/lonely");
    const mark = problemMark(lonely).rect;
    expect(tooltipAt(drawn, { x: mark.x + 2, y: mark.y + 2 })).toBe("empty-input");
    expect(tooltipAt(drawn, { x: lonely.box.x + 40, y: lonely.box.y + 15 })).toBeNull();
    const f = find("/f");
    expect(tooltipAt(drawn, { x: problemMark(f).rect.x + 2, y: problemMark(f).rect.y + 2 })).toBeNull();
  });

  it("shows the message of a problem the host supplied", () => {
    const problems = [...validate(graph, types), { type: "adapter", path: "/lonely", severity: "warning", message: "cook took 12 s" } as const];
    const withHost = scene({ graph, types, layout, view: initialView(), selection: EMPTY_SELECTION, problems });
    const mark = problemMark(find("/lonely")).rect;
    expect(tooltipAt(withHost, { x: mark.x + 2, y: mark.y + 2 })).toBe("empty-input, cook took 12 s");
  });

  it("has nothing on empty space", () => {
    expect(tooltipAt(drawn, { x: -500, y: -500 })).toBeNull();
  });
});
