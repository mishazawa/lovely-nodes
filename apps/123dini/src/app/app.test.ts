import { applyTransaction } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypes } from "../adapter/index.js";
import { EMPTY_COOK_CACHE } from "../cook/index.js";
import {
  createAttribute,
  geometryFromArrays,
  gridFixture,
  quadFixture,
  withAttribute,
  withGroup,
} from "../geometry/index.js";
import { DEFAULT_WRANGLE_SNIPPET } from "../operations/index.js";
import { cookDisplay, cookSheet, sheetTarget, templatedNodes } from "./cookDisplay.js";
import { editorProblems } from "./editorProblems.js";
import { INITIAL_SOURCE, INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";
import { problemLines } from "./problemLines.js";
import { componentNames, formatNumber, spreadsheetTable, visibleRows } from "./spreadsheet.js";

describe("spreadsheetTable", () => {
  it("one column per component of P, one row per point, float32 noise trimmed", () => {
    const quad = quadFixture();
    const table = spreadsheetTable(withAttribute(quad, "point", "w", createAttribute("float", 4, [0.1])), "point");
    expect(table.columns).toEqual(["point", "P[x]", "P[y]", "P[z]", "w"]);
    expect(table.total).toBe(4);
    expect(table.rows[0]).toEqual(["0", "-0.5", "0", "-0.5", "0.1"]);
  });

  it("names matrix components by index and shows ints and strings as they are", () => {
    expect(componentNames("matrix2")).toEqual(["[0]", "[1]", "[2]", "[3]"]);
    expect(componentNames("vector4")).toEqual(["[x]", "[y]", "[z]", "[w]"]);
    const geometry = geometryFromArrays({
      points: [[0, 0, 0]],
      detailAttributes: { name: { type: "string", values: ["box"] }, n: { type: "int", values: [3] } },
    });
    const table = spreadsheetTable(geometry, "detail");
    expect(table.columns).toEqual(["detail", "name", "n"]);
    expect(table.rows).toEqual([["0", "box", "3"]]);
  });

  it("adds group columns, and the point of each vertex", () => {
    const quad = withGroup(quadFixture(), "vertex", "corner", Uint8Array.from([1, 0, 0, 1]));
    const table = spreadsheetTable(quad, "vertex");
    expect(table.columns).toEqual(["vertex", "→ point", "group:corner"]);
    expect(table.rows.map((row) => row.join(" "))).toEqual(["0 0 1", "1 1 0", "2 2 0", "3 3 1"]);
  });

  it("says of each primitive whether it is closed", () => {
    const shapes = geometryFromArrays({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], polygons: [[0, 1, 2], [0, 1, 2]], open: [1] });
    const table = spreadsheetTable(shapes, "primitive");
    expect(table.columns).toEqual(["prim", "closed"]);
    expect(table.rows).toEqual([["0", "1"], ["1", "0"]]);
  });

  it("builds only the rows of the window, keeping the total", () => {
    const table = spreadsheetTable(gridFixture(3, 3), "point", { start: 6, count: 5 });
    expect(table.rows.map((row) => row[0])).toEqual(["6", "7", "8"]);
    expect(table.start).toBe(6);
    expect(table.total).toBe(9);
  });

  it("finds the rows a scrolled view shows, with overscan, clamped to the table", () => {
    expect(visibleRows(0, 100, 20, 1000, 2)).toEqual({ start: 0, count: 7 });
    expect(visibleRows(400, 100, 20, 1000, 2)).toEqual({ start: 18, count: 9 });
    expect(visibleRows(19_900, 200, 20, 1000, 2)).toEqual({ start: 993, count: 7 });
    expect(visibleRows(0, 100, 20, 0, 2)).toEqual({ start: 0, count: 0 });
  });

  it("formats numbers to six significant digits", () => {
    expect(formatNumber(Math.fround(0.1))).toBe("0.1");
    expect(formatNumber(-3)).toBe("-3");
    expect(formatNumber(1 / 3)).toBe("0.333333");
  });
});

describe("problemLines", () => {
  it("puts line:column before a snippet problem", () => {
    const at = { line: 2, column: 8, offset: 17 };
    expect(
      problemLines([
        { path: "/w", severity: "error", message: "'nope' is not declared", range: { start: at, end: at } },
        { path: "/x", severity: "warning", message: "plain" },
      ]),
    ).toEqual([
      { path: "/w", severity: "error", text: "2:8 'nope' is not declared" },
      { path: "/x", severity: "warning", text: "plain" },
    ]);
  });
});

describe("editorProblems", () => {
  it("makes adapter problems: line:column and the snippet parm for a snippet problem, the bare message otherwise", () => {
    const at = { line: 2, column: 8, offset: 17 };
    const problems = [
      { path: "/w", severity: "error", message: "'nope' is not declared", range: { start: at, end: at } },
      { path: "/x", severity: "warning", message: "plain" },
    ] as const;
    expect(editorProblems(problems)).toEqual([
      { type: "adapter", path: "/w", severity: "error", message: "2:8 'nope' is not declared", parm: "snippet" },
      { type: "adapter", path: "/x", severity: "warning", message: "plain" },
    ]);
    expect(editorProblems([])).toEqual([]);
  });

  function cookWithSnippet(snippet: string) {
    const graph = initialGraph(nodeTypes);
    const wrangle = graph.nodes[INITIAL_WRANGLE];
    if (wrangle === undefined) throw new Error("no wrangle");
    const changed = { ...graph, nodes: { ...graph.nodes, [INITIAL_WRANGLE]: { ...wrangle, parms: { ...wrangle.parms, snippet } } } };
    return editorProblems(cookDisplay(changed, "/", EMPTY_COOK_CACHE).problems);
  }

  it("marks a wrangle whose snippet does not compile as an error on its snippet parm", () => {
    const problems = cookWithSnippet("@P.y += nope;");
    expect(problems.length).toBeGreaterThan(0);
    expect(problems[0]).toMatchObject({ type: "adapter", path: INITIAL_WRANGLE, severity: "error", parm: "snippet" });
    expect(problems[0]?.message).toMatch(/^1:\d+ /);
  });

  it("gives an empty list for a clean cook", () => {
    expect(cookWithSnippet(DEFAULT_WRANGLE_SNIPPET)).toEqual([]);
  });
});

describe("the initial graph", () => {
  it("is a test geometry wired into a wrangle that holds the display flag, with default parms", () => {
    const graph = initialGraph(nodeTypes);
    expect(graph.nodes[INITIAL_SOURCE]?.parms).toEqual({ shape: "grid" });
    expect(graph.nodes[INITIAL_WRANGLE]?.parms).toEqual({ group: "", class: "points", snippet: DEFAULT_WRANGLE_SNIPPET });
    expect(graph.nodes[INITIAL_WRANGLE]?.flags.display).toBe(true);
    expect(graph.nodes[INITIAL_SOURCE]?.flags.display).toBeUndefined();
    expect(graph.wires).toHaveLength(1);
  });

  it("cooks to the lifted grid with no problems", () => {
    const result = cookDisplay(initialGraph(nodeTypes), "/", EMPTY_COOK_CACHE);
    expect(result.display).toBe(INITIAL_WRANGLE);
    expect(result.problems).toEqual([]);
    const table = spreadsheetTable(result.geometry ?? quadFixture(), "point");
    expect(table.total).toBe(9);
    expect(table.rows.every((row) => row[2] === "0.1")).toBe(true);
  });

  it("a network with no display node shows nothing", () => {
    const result = cookDisplay({ nodes: {}, wires: [] }, "/", EMPTY_COOK_CACHE);
    expect(result.display).toBeUndefined();
    expect(result.geometry).toBeUndefined();
  });
});

describe("the spreadsheet's node", () => {
  it("is the selected geometry node of the current network, else the display node", () => {
    const graph = initialGraph(nodeTypes);
    expect(sheetTarget(graph, "/", INITIAL_SOURCE, INITIAL_WRANGLE)).toBe(INITIAL_SOURCE);
    expect(sheetTarget(graph, "/", null, INITIAL_WRANGLE)).toBe(INITIAL_WRANGLE);
    expect(sheetTarget(graph, "/", "/missing", INITIAL_WRANGLE)).toBe(INITIAL_WRANGLE);
    expect(sheetTarget(graph, "/elsewhere", INITIAL_SOURCE, undefined)).toBeUndefined();
  });

  it("is cooked with the display cook's cache: an upstream node is a cache hit", () => {
    const graph = initialGraph(nodeTypes);
    const display = cookDisplay(graph, "/", EMPTY_COOK_CACHE);
    const first = cookSheet(graph, display, INITIAL_SOURCE);
    const again = cookSheet(graph, cookDisplay(graph, "/", first.cache), INITIAL_SOURCE);
    expect(first.display).toBe(INITIAL_SOURCE);
    expect(first.geometry?.points.count).toBe(9);
    expect(again.geometry).toBe(first.geometry);
  });

  it("is the display cook itself when the display node is shown", () => {
    const graph = initialGraph(nodeTypes);
    const display = cookDisplay(graph, "/", EMPTY_COOK_CACHE);
    expect(cookSheet(graph, display, INITIAL_WRANGLE)).toBe(display);
  });
});

describe("templatedNodes", () => {
  it("lists the network's templated nodes but the display node", () => {
    const graph = initialGraph(nodeTypes);
    expect(templatedNodes(graph, "/", INITIAL_WRANGLE)).toEqual([]);
    const result = applyTransaction(
      graph,
      [
        { type: "flag/set", path: INITIAL_SOURCE, flag: "template", value: true },
        { type: "flag/set", path: INITIAL_WRANGLE, flag: "template", value: true },
      ],
      nodeTypes,
    );
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(templatedNodes(result.graph, "/", INITIAL_WRANGLE)).toEqual([INITIAL_SOURCE]);
    expect(templatedNodes(result.graph, "/", undefined)).toEqual([INITIAL_SOURCE, INITIAL_WRANGLE].sort());
    expect(templatedNodes(result.graph, "/elsewhere", undefined)).toEqual([]);
  });
});
