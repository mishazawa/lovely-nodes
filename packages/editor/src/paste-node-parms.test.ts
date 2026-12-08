import { createStore, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { duplicateSelection } from "./duplicate-selection.js";
import { copyFragment, fragmentText, parseFragment, type Fragment } from "./fragment.js";
import { pastedParmValue } from "./parm-paste.js";
import { pasteFragment, type PasteResult } from "./paste-fragment.js";
import { BEGIN, blockGraph, blockNode, blockTypes as types, END, subnetNode } from "./test/block-fixtures.js";

// `node` parms follow copy, paste and duplicate as parm references do (ADR 0029).

function throughClipboard(graph: Graph, network: string, paths: readonly string[]): Fragment {
  const copied = copyFragment(graph, {}, network, paths);
  if (copied === null) throw new Error("nothing copied");
  const parsed = parseFragment(fragmentText(copied), types);
  if (parsed === null) throw new Error("clipboard text did not parse");
  return parsed;
}

function applied(graph: Graph, result: PasteResult | null): Graph {
  if (result === null) throw new Error("nothing pasted");
  const store = createStore({ graph, types });
  const outcome = store.dispatch(result.transaction);
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome.error)}`);
  return store.getGraph();
}

function paste(graph: Graph, fragment: Fragment, network: string): PasteResult | null {
  return pasteFragment({ graph, types, fragment, network, layout: {}, corner: { x: 0, y: 0 } });
}

function linkOf(graph: Graph, path: string): unknown {
  return graph.nodes[path]?.parms["block"];
}

describe("node parms on copy and paste (ADR 0029)", () => {
  it("points a begin copied with its end at the copied end", () => {
    const graph = blockGraph();
    const fragment = throughClipboard(graph, "/", ["/begin1", "/blur1", "/end1"]);
    const after = applied(graph, paste(graph, fragment, "/"));
    expect(linkOf(after, "/begin2")).toBe("../end2");
    expect(linkOf(after, "/begin1")).toBe("../end1");
  });

  it("keeps the end of a begin copied alone, its path recomputed from where it lands", () => {
    const graph: Graph = { ...blockGraph(), nodes: { ...blockGraph().nodes, "/geo1": subnetNode() } };
    const fragment = throughClipboard(graph, "/", ["/begin1"]);
    expect(linkOf(applied(graph, paste(graph, fragment, "/")), "/begin2")).toBe("../end1");
    expect(linkOf(applied(graph, paste(graph, fragment, "/geo1")), "/geo1/begin1")).toBe("../../end1");
  });

  it("keeps an absolute path absolute, following a copied target", () => {
    const graph = blockGraph();
    const absolute = { ...graph, nodes: { ...graph.nodes, "/begin1": blockNode(BEGIN, { block: "/end1" }) } };
    const both = throughClipboard(absolute, "/", ["/begin1", "/blur1", "/end1"]);
    expect(linkOf(applied(absolute, paste(absolute, both, "/")), "/begin2")).toBe("/end2");
    const alone = throughClipboard(absolute, "/", ["/begin1"]);
    expect(linkOf(applied(absolute, paste(absolute, alone, "/")), "/begin2")).toBe("/end1");
  });

  it("leaves an empty path and an expression's text as they are", () => {
    const graph = blockGraph();
    const odd = { ...graph, nodes: { ...graph.nodes, "/begin1": blockNode(BEGIN, { block: "" }), "/m": blockNode(BEGIN, { block: { expr: "(ch ../end1/iterations)" } }) } };
    const fragment = throughClipboard(odd, "/", ["/begin1", "/m"]);
    const after = applied(odd, paste(odd, fragment, "/"));
    expect(linkOf(after, "/begin2")).toBe("");
    expect(linkOf(after, "/m1")).toEqual({ expr: "(ch ../end1/iterations)" });
  });

  it("does the same on duplicate (Alt+drag pastes through the same pasteFragment)", () => {
    const graph = blockGraph();
    const duplicated = duplicateSelection({ graph, types, network: "/", layout: {}, paths: ["/begin1", "/blur1", "/end1"] });
    expect(linkOf(applied(graph, duplicated), "/begin2")).toBe("../end2");

    const alone = duplicateSelection({ graph, types, network: "/", layout: {}, paths: ["/begin1"] });
    expect(linkOf(applied(graph, alone), "/begin2")).toBe("../end1");
  });
});

describe("Paste Value between node parms (ADR 0029)", () => {
  const graph: Graph = {
    nodes: {
      "/end1": blockNode(END),
      "/begin1": blockNode(BEGIN, { block: "../end1" }),
      "/geo1": subnetNode(),
      "/geo1/begin2": blockNode(BEGIN),
    },
    wires: [],
  };

  it("rewrites the path for the new holder, keeping its target", () => {
    expect(pastedParmValue(graph, types, { node: "/begin1", parm: "block" }, "/geo1/begin2", "block", "value")).toBe("../../end1");
  });
});
