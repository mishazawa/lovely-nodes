import { SUBNET_INPUT_TYPE, createRegistry, validate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { FLAG_SIDE_WIDTH, FLAG_WIDTH, MULTI_BAR_HEIGHT, NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import { hitTest } from "./hit-test.js";
import { EMPTY_SELECTION, scene, sampleWire, shortTypeName, type SceneInput } from "./scene.js";
import { selectNode, selectNodes, selectWire } from "./selection.js";
import { graphOf, node, subnet, subnetInput, subnetOutput, subnetTypes, types, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

function input(overrides: Partial<SceneInput> & Pick<SceneInput, "graph" | "layout">): SceneInput {
  return {
    types,
    view: initialView(),
    selection: EMPTY_SELECTION,
    problems: validate(overrides.graph, types),
    ...overrides,
  };
}

const chain = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }) }, [wire("/src", "/f")]);
const chainLayout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 } };

describe("scene", () => {
  it("draws a box per positioned node with its name, type and flags", () => {
    const result = scene(input({ graph: chain, layout: chainLayout }));
    expect(result.nodes.map((n) => [n.path, n.name, n.typeLabel, n.display])).toEqual([
      ["/f", "f", "filter", true],
      ["/src", "src", "source", false],
    ]);
    const f = result.nodes[0];
    expect(f?.box).toEqual({ x: 0, y: 100, width: NODE_WIDTH, height: NODE_HEIGHT });
    expect(f?.bypassFlag).toEqual({ x: 0, y: 100, width: FLAG_WIDTH, height: NODE_HEIGHT });
    expect(f?.lockFlag).toEqual({ x: FLAG_WIDTH, y: 100, width: FLAG_WIDTH, height: NODE_HEIGHT });
    expect(f?.templateFlag).toEqual({ x: NODE_WIDTH - 2 * FLAG_WIDTH, y: 100, width: FLAG_WIDTH, height: NODE_HEIGHT });
    expect(f?.displayFlag).toEqual({ x: NODE_WIDTH - FLAG_WIDTH, y: 100, width: FLAG_WIDTH, height: NODE_HEIGHT });
  });

  it("colours a node with its own colour, else its type's, else none; a changed colour rebuilds only that node (ADR 0033)", () => {
    const coloured = createRegistry(Object.values(types).map((each) => (each.type === "test::source::v1" ? { ...each, colour: "#35587f" } : each)));
    const first = input({ graph: chain, layout: chainLayout, types: coloured });
    const before = scene(first);
    expect(before.nodes.map((n) => [n.path, n.colour])).toEqual([
      ["/f", null],
      ["/src", "#35587f"],
    ]);
    const second = { ...first, appearance: { "/f": { colour: "#7a3b3b" } } };
    const after = scene(second, { input: first, scene: before });
    expect(after.nodes.map((n) => [n.path, n.colour])).toEqual([
      ["/f", "#7a3b3b"],
      ["/src", "#35587f"],
    ]);
    expect(after.nodes[1]).toBe(before.nodes[1]);
    expect(after).toEqual(scene(second));
  });

  it("gives each node its type's icon id, and none to a type without one or an unknown type (ADR 0032)", () => {
    const withIcon = createRegistry([...Object.values(types).map((each) => (each.type === "test::filter::v1" ? { ...each, icon: "funnel" } : each))]);
    const graph = graphOf({ "/src": node("source"), "/f": node("filter", { display: true }), "/x": node("gone") }, [wire("/src", "/f")]);
    const layout = { ...chainLayout, "/x": { x: 0, y: 200 } };
    const result = scene(input({ graph, layout, types: withIcon, problems: [] }));
    expect(result.nodes.map((n) => [n.path, n.icon])).toEqual([
      ["/f", "funnel"],
      ["/src", null],
      ["/x", null],
    ]);
  });

  it("puts inputs on the top edge and outputs on the bottom edge", () => {
    const graph = graphOf({ "/o": node("overlay") });
    const [overlay] = scene(input({ graph, layout: { "/o": { x: 0, y: 0 } } })).nodes;
    expect(overlay?.inputs.map((p) => [p.x, p.y, p.required])).toEqual([
      [NODE_WIDTH / 4, 0, true],
      [NODE_WIDTH / 2, 0, true],
      [(NODE_WIDTH * 3) / 4, 0, false],
    ]);
    expect(overlay?.outputs.map((p) => [p.x, p.y])).toEqual([[NODE_WIDTH / 2, NODE_HEIGHT]]);
  });

  it("curves a wire from the output dot down to the input dot", () => {
    const [w] = scene(input({ graph: chain, layout: chainLayout })).wires;
    expect(w?.start).toEqual({ x: NODE_WIDTH / 2, y: NODE_HEIGHT });
    expect(w?.end).toEqual({ x: NODE_WIDTH / 2, y: 100 });
    expect(w?.control1.y).toBeGreaterThan(w?.start.y ?? 0);
    expect(w?.control2.y).toBeLessThan(w?.end.y ?? 0);
    expect([w?.control1.x, w?.control2.x]).toEqual([NODE_WIDTH / 2, NODE_WIDTH / 2]);
  });

  it("marks a node holding a broken reference or a reference cycle as a problem node, its ports untouched", () => {
    const src = { ...node("source"), parms: { a: { expr: "(ch ../gone/x)" }, b: { expr: "(ch b)" } } };
    const graph = graphOf({ "/src": src, "/f": node("filter") }, [wire("/src", "/f")]);
    const result = scene(input({ graph, layout: chainLayout }));
    const srcNode = result.nodes.find((n) => n.path === "/src");
    expect(srcNode?.problems.map((p) => p.type).filter((type) => type !== "undeclared-parm")).toEqual([
      "broken-reference",
      "reference-cycle",
    ]);
    expect(srcNode?.outputs.map((p) => p.problem)).toEqual([false]);
    expect(result.wires[0]?.problem).toBe(false);
  });

  it("marks problem nodes, empty required inputs and mismatched wires", () => {
    const graph = graphOf(
      { "/a": node("audio"), "/f": node("filter"), "/o": node("overlay") },
      [wire("/a", "/f")],
    );
    const layout = { "/a": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/o": { x: 200, y: 100 } };
    const result = scene(input({ graph, layout }));
    const byPath = new Map(result.nodes.map((n) => [n.path, n]));
    expect(byPath.get("/a")?.problems).toEqual([]);
    expect(byPath.get("/f")?.problems.map((p) => p.type)).toEqual(["port-type-mismatch"]);
    expect(byPath.get("/f")?.inputs[0]?.problem).toBe(true);
    expect(result.wires[0]?.problem).toBe(true);
    expect(byPath.get("/o")?.inputs.map((p) => p.problem)).toEqual([true, true, false]);
  });

  it("shows the bypass flag and the selection", () => {
    const graph = graphOf({ "/src": node("source"), "/f": node("filter", { bypass: true }) }, [wire("/src", "/f")]);
    const result = scene(input({ graph, layout: chainLayout, selection: selectNode("/src") }));
    const byPath = new Map(result.nodes.map((n) => [n.path, n]));
    expect(byPath.get("/f")?.bypass).toBe(true);
    expect(byPath.get("/src")?.selected).toBe(true);
    expect(byPath.get("/f")?.selected).toBe(false);
    expect(result.wires[0]?.selected).toBe(false);
    const onWire = scene(input({ graph, layout: chainLayout, selection: selectWire({ node: "/f", input: 0 }) }));
    expect(onWire.wires[0]?.selected).toBe(true);
    expect(onWire.nodes.some((n) => n.selected)).toBe(false);
  });

  it("marks every selected node and the current one apart, and passes the selection box through", () => {
    const box = { x: -10, y: -10, width: 200, height: 150 };
    const result = scene(input({ graph: chain, layout: chainLayout, selection: selectNodes(["/src", "/f"], "/src"), box }));
    const byPath = new Map(result.nodes.map((n) => [n.path, n]));
    expect(byPath.get("/src")).toMatchObject({ selected: true, current: true });
    expect(byPath.get("/f")).toMatchObject({ selected: true, current: false });
    expect(result.box).toEqual(box);
    expect(scene(input({ graph: chain, layout: chainLayout })).box).toBeNull();
  });

  it("draws only the view's network and skips nodes without a position", () => {
    const graph = graphOf({ "/net": node("source"), "/net/inner": node("source"), "/loose": node("source") });
    const result = scene(input({ graph, layout: { "/net": { x: 0, y: 0 }, "/net/inner": { x: 0, y: 0 } } }));
    expect(result.nodes.map((n) => n.path)).toEqual(["/net"]);
    const inner = scene(input({ graph, layout: { "/net/inner": { x: 5, y: 5 } }, view: initialView("/net") }));
    expect(inner.nodes.map((n) => n.path)).toEqual(["/net/inner"]);
  });

  it("still draws a wire into an unknown node type", () => {
    const graph = graphOf({ "/src": node("source"), "/u": { type: "other::thing::v3", parms: {}, flags: {} } }, [
      wire("/src", "/u", 1),
    ]);
    const result = scene(input({ graph, layout: { "/src": { x: 0, y: 0 }, "/u": { x: 0, y: 100 } } }));
    const unknown = result.nodes.find((n) => n.path === "/u");
    expect(unknown?.typeLabel).toBe("thing");
    expect(unknown?.inputs).toHaveLength(2);
    expect(result.wires).toHaveLength(1);
  });

  it("reports the bounds of the drawn nodes, or null when empty", () => {
    expect(scene(input({ graph: chain, layout: chainLayout })).bounds).toEqual({
      x: 0,
      y: 0,
      width: NODE_WIDTH,
      height: 100 + NODE_HEIGHT,
    });
    expect(scene(input({ graph: graphOf({}), layout: {} })).bounds).toBeNull();
  });

  it("carries the view through untouched", () => {
    const view = { network: "/", x: 12, y: 34, scale: 0.5 };
    expect(scene(input({ graph: chain, layout: chainLayout, view })).view).toBe(view);
  });

  it("puts the selected nodes after the others and the current one last, so it is drawn on top and hit first", () => {
    const graph = graphOf({ "/a": node("source"), "/b": node("filter"), "/c": node("filter"), "/d": node("filter") });
    // All four on one spot.
    const layout = { "/a": { x: 0, y: 0 }, "/b": { x: 0, y: 0 }, "/c": { x: 0, y: 0 }, "/d": { x: 0, y: 0 } };
    const plain = scene(input({ graph, layout }));
    const order = plain.nodes.map((n) => n.path);
    const [first, second, third, fourth] = order;
    const result = scene(input({ graph, layout, selection: selectNodes([first ?? "", third ?? ""], first ?? "") }));
    expect(result.nodes.map((n) => n.path)).toEqual([second, fourth, third, first]);
    expect(hitTest(result, { x: 40, y: 15 })).toMatchObject({ kind: "node", path: first });
  });
});

describe("scene: multi-inputs", () => {
  const sources = { "/a": node("source"), "/b": node("source"), "/c": node("source") };
  const merged = graphOf({ ...sources, "/m": node("merge", { display: true }) }, [
    wire("/a", "/m", 0),
    wire("/b", "/m", 1),
    wire("/c", "/m", 2),
  ]);
  const mergedLayout = { "/a": { x: 0, y: 0 }, "/b": { x: 200, y: 0 }, "/c": { x: 400, y: 0 }, "/m": { x: 100, y: 100 } };
  const barWidth = NODE_WIDTH - 2 * FLAG_SIDE_WIDTH;

  it("draws a bar between the flags with one end per wire, in order, and a free slot after them", () => {
    const m = scene(input({ graph: merged, layout: mergedLayout })).nodes.find((n) => n.path === "/m");
    expect(m?.multiInput).toEqual({
      first: 0,
      count: 3,
      bar: { x: 100 + FLAG_SIDE_WIDTH, y: 100 - MULTI_BAR_HEIGHT / 2, width: barWidth, height: MULTI_BAR_HEIGHT },
      slot: { x: 100 + FLAG_SIDE_WIDTH + (barWidth * 4) / 5, y: 100 },
      problem: false,
      label: null,
      help: null,
    });
    expect(m?.inputs.map((p) => [p.index, p.x, p.y, p.connected])).toEqual([
      [0, 100 + FLAG_SIDE_WIDTH + barWidth / 5, 100, true],
      [1, 100 + FLAG_SIDE_WIDTH + (barWidth * 2) / 5, 100, true],
      [2, 100 + FLAG_SIDE_WIDTH + (barWidth * 3) / 5, 100, true],
    ]);
  });

  it("ends each wire at its own end on the bar", () => {
    const result = scene(input({ graph: merged, layout: mergedLayout }));
    const m = result.nodes.find((n) => n.path === "/m");
    expect(result.wires.map((w) => [w.from.node, w.end.x])).toEqual(m?.inputs.map((p, i) => [["/a", "/b", "/c"][i], p.x]));
  });

  it("puts fixed inputs left of the bar, and the bar's ends continue the input numbers", () => {
    const graph = graphOf({ "/a": node("source"), "/s": node("audio"), "/x": node("mix") }, [wire("/a", "/x", 0), wire("/s", "/x", 1)]);
    const layout = { "/a": { x: 0, y: 0 }, "/s": { x: 200, y: 0 }, "/x": { x: 0, y: 100 } };
    const x = scene(input({ graph, layout })).nodes.find((n) => n.path === "/x");
    const column = barWidth / 3;
    expect(x?.multiInput?.first).toBe(1);
    expect(x?.multiInput?.count).toBe(1);
    expect(x?.multiInput?.bar.x).toBeCloseTo(FLAG_SIDE_WIDTH + column);
    expect(x?.multiInput?.bar.width).toBeCloseTo(2 * column);
    expect(x?.inputs[0]?.x).toBeCloseTo(FLAG_SIDE_WIDTH + column / 2);
    expect(x?.inputs[1]?.x).toBeCloseTo(FLAG_SIDE_WIDTH + column + (2 * column) / 3);
    expect(x?.multiInput?.slot.x).toBeCloseTo(FLAG_SIDE_WIDTH + column + (2 * column * 2) / 3);
  });

  it("shows an empty multi-input as a bar with only its free slot, marked when below its min", () => {
    const graph = graphOf({ "/m": node("merge") });
    const m = scene(input({ graph, layout: { "/m": { x: 0, y: 0 } } })).nodes[0];
    expect(m?.inputs).toEqual([]);
    expect(m?.multiInput?.count).toBe(0);
    expect(m?.multiInput?.slot.x).toBe(FLAG_SIDE_WIDTH + barWidth / 2);
    expect(m?.multiInput?.problem).toBe(true);
  });

  it("gives no bar to a node type without a multi-input", () => {
    expect(scene(input({ graph: chain, layout: chainLayout })).nodes.every((n) => n.multiInput === null)).toBe(true);
  });

  it("hit-tests a wire end above the bar, and the bar elsewhere along it as an append", () => {
    const result = scene(input({ graph: merged, layout: mergedLayout }));
    const m = result.nodes.find((n) => n.path === "/m");
    const end = m?.inputs[1];
    expect(end && hitTest(result, { x: end.x, y: end.y + 2 })).toMatchObject({ kind: "input", path: "/m", input: 1 });
    const slot = m?.multiInput?.slot;
    expect(slot && hitTest(result, { x: slot.x, y: slot.y - 6 })).toMatchObject({ kind: "multi-input", path: "/m", append: 3 });
  });
});

describe("hitTest", () => {
  const result = scene(input({ graph: chain, layout: chainLayout }));

  it("finds flags and ports above the node body", () => {
    expect(hitTest(result, { x: 5, y: 110 })).toMatchObject({ kind: "flag", path: "/f", flag: "bypass" });
    expect(hitTest(result, { x: NODE_WIDTH - 5, y: 110 })).toMatchObject({ kind: "flag", path: "/f", flag: "display" });
    expect(hitTest(result, { x: 60, y: 115 })).toMatchObject({ kind: "node", path: "/f" });
    expect(hitTest(result, { x: NODE_WIDTH / 2 + 3, y: 100 })).toMatchObject({ kind: "input", path: "/f", input: 0 });
    expect(hitTest(result, { x: NODE_WIDTH / 2, y: NODE_HEIGHT + 4 })).toMatchObject({ kind: "output", path: "/src", output: 0 });
  });

  it("finds a wire near its curve, and nothing in empty space", () => {
    const [w] = result.wires;
    const middle = w === undefined ? undefined : sampleWire(w)[8];
    expect(middle && hitTest(result, { x: middle.x + 4, y: middle.y })).toMatchObject({ kind: "wire", to: { node: "/f", input: 0 } });
    expect(hitTest(result, { x: 400, y: 400 })).toBeNull();
  });
});

describe("scene at subnet boundaries", () => {
  // Outside, a subnet fed into inputs 1 and 3 (ports 0 and 2); inside, one node per input and an output.
  const graph = graphOf(
    {
      "/file1": node("source", { display: true }),
      "/file2": node("source"),
      "/grade": subnet(),
      "/grade/subnet_input1": subnetInput(1),
      "/grade/subnet_input2": subnetInput(2),
      "/grade/subnet_input3": subnetInput(3),
      "/grade/subnet_output1": subnetOutput(1),
    },
    [wire("/file1", "/grade", 0), wire("/file2", "/grade", 2, 0), wire("/grade/subnet_input1", "/grade/subnet_output1")],
  );
  const layout = {
    "/file1": { x: 0, y: 0 },
    "/file2": { x: 200, y: 0 },
    "/grade": { x: 0, y: 100 },
    "/grade/subnet_input1": { x: 0, y: 0 },
    "/grade/subnet_input2": { x: 200, y: 0 },
    "/grade/subnet_input3": { x: 400, y: 0 },
    "/grade/subnet_output1": { x: 0, y: 100 },
  };
  const drawn = (network: string) =>
    scene({ graph, types: subnetTypes, layout, view: initialView(network), selection: EMPTY_SELECTION, problems: validate(graph, subnetTypes) });

  it("numbers a subnet's input dots from 1 and dims the unwired ones", () => {
    const grade = drawn("/").nodes.find((n) => n.path === "/grade");
    expect(grade?.role).toBe("subnet");
    expect(grade?.inputs.map((port) => [port.number, port.connected, port.dimmed])).toEqual([
      [1, true, false],
      [2, false, true],
      [3, true, false],
      [4, false, true],
    ]);
  });

  it("adds the type in brackets after a name that does not say it", () => {
    const graph = graphOf({ "/filter6": node("filter"), "/asd": node("filter"), "/MyFilter": node("filter") });
    const layout = { "/filter6": { x: 0, y: 0 }, "/asd": { x: 0, y: 100 }, "/MyFilter": { x: 0, y: 200 } };
    const result = scene(input({ graph, layout }));
    expect(result.nodes.map((n) => [n.name, n.sideNote])).toEqual([
      ["MyFilter", null],
      ["asd", "filter"],
      ["filter6", null],
    ]);
  });

  it("shows a boundary node's caption as its side note", () => {
    const inside = drawn("/grade").nodes;
    expect(inside[0]?.sideNote).toBe("input 1 ← file1");
  });

  it("does not number or dim the dots of ordinary nodes", () => {
    const [overlay] = scene(input({ graph: graphOf({ "/o": node("overlay") }), layout: { "/o": { x: 0, y: 0 } } })).nodes;
    expect(overlay?.role).toBe("node");
    expect(overlay?.caption).toBeNull();
    expect(overlay?.inputs.map((port) => [port.number, port.dimmed])).toEqual([
      [null, false],
      [null, false],
      [null, false],
    ]);
  });

  it("labels each subnet_input inside with its input and the outer source feeding it", () => {
    const inside = drawn("/grade").nodes;
    expect(inside.map((n) => [n.path, n.role, n.caption])).toEqual([
      ["/grade/subnet_input1", "subnet-input", "input 1 ← file1"],
      ["/grade/subnet_input2", "subnet-input", "input 2 ← (not connected)"],
      ["/grade/subnet_input3", "subnet-input", "input 3 ← file2"],
      ["/grade/subnet_output1", "subnet-output", "output 1"],
    ]);
  });

  it("names a source's output when it is not the first", () => {
    const twoOutputs = graphOf(
      { "/s": node("source"), "/n": subnet(), "/n/subnet_input1": subnetInput(1) },
      [wire("/s", "/n", 0, 1)],
    );
    const result = scene({
      graph: twoOutputs,
      types: subnetTypes,
      layout: { "/n/subnet_input1": { x: 0, y: 0 } },
      view: initialView("/n"),
      selection: EMPTY_SELECTION,
      problems: [],
    });
    expect(result.nodes[0]?.caption).toBe("input 1 ← s (output 1)");
  });

  it("captions a boundary node whose port number is an expression with the expression's text", () => {
    const graph = graphOf({
      "/n": subnet(),
      "/n/subnet_input1": { type: SUBNET_INPUT_TYPE, parms: { input: { expr: "(ch ../k)" } }, flags: {} },
    });
    const result = scene({
      graph,
      types: subnetTypes,
      layout: { "/n/subnet_input1": { x: 0, y: 0 } },
      view: initialView("/n"),
      selection: EMPTY_SELECTION,
      problems: [],
    });
    expect(result.nodes[0]?.caption).toBe("input (ch ../k) ← (not connected)");
  });

  it("treats a boundary node outside any subnet as an ordinary node", () => {
    const stray = graphOf({ "/subnet_input1": subnetInput(1) });
    const [found] = scene({
      graph: stray,
      types: subnetTypes,
      layout: { "/subnet_input1": { x: 0, y: 0 } },
      view: initialView(),
      selection: EMPTY_SELECTION,
      problems: validate(stray, subnetTypes),
    }).nodes;
    expect(found?.role).toBe("node");
    expect(found?.caption).toBeNull();
  });
});

describe("drop-onto-wire highlight", () => {
  it("marks the target wire accepted or mismatched, and no other", () => {
    const graph = graphOf({ "/src": node("source"), "/f": node("filter"), "/a": node("audio"), "/m": node("mix") }, [
      wire("/src", "/f"),
      wire("/a", "/m", 1),
    ]);
    const layout = { "/src": { x: 0, y: 0 }, "/f": { x: 0, y: 100 }, "/a": { x: 200, y: 0 }, "/m": { x: 200, y: 100 } };
    const accepted = scene(input({ graph, layout, insertTarget: { wire: { node: "/f", input: 0 }, accepted: true } }));
    expect(accepted.wires.map((w) => [w.to.node, w.insert])).toEqual([
      ["/f", "accepted"],
      ["/m", null],
    ]);
    const mismatch = scene(input({ graph, layout, insertTarget: { wire: { node: "/m", input: 1 }, accepted: false } }));
    expect(mismatch.wires.map((w) => w.insert)).toEqual([null, "mismatch"]);
    expect(scene(input({ graph, layout })).wires.map((w) => w.insert)).toEqual([null, null]);
  });
});

describe("shortTypeName", () => {
  it("takes the middle of a namespaced type", () => {
    expect(shortTypeName("ffmpeg::hflip::v1")).toBe("hflip");
    expect(shortTypeName("plain")).toBe("plain");
  });
});
