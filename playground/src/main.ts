import { compile, ffmpegTypes, formatCommand } from "@lovely-nodes/adapter-ffmpeg";
import { createStore, nameOf, saveGraph, validate, type Graph } from "@lovely-nodes/core";
import { describeProblem, mountNetworkView, mountParmPanel } from "@lovely-nodes/editor";
import { buildSampleGraph } from "./build-graph.js";

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

const store = createStore({ graph: buildSampleGraph(), types: ffmpegTypes });
const network = mountNetworkView({ element: element("network"), store, types: ffmpegTypes });
mountParmPanel({ element: element("parms"), store, types: ffmpegTypes, selection: network });

function renderPanels(graph: Graph): void {
  const result = compile(graph, ffmpegTypes);
  const commandView = element("command");
  commandView.classList.toggle("problem", !result.ok);
  commandView.textContent = result.ok
    ? formatCommand(result.args)
    : `Can't compile:\n${result.problems.map((p) => ("path" in p ? `${p.path}: ${p.type}` : p.type)).join("\n")}`;

  const problems = validate(graph, ffmpegTypes);
  const list = element("problems");
  list.replaceChildren();
  if (problems.length === 0) {
    const none = document.createElement("div");
    none.className = "muted";
    none.textContent = "No problems.";
    list.append(none);
  }
  for (const problem of problems) {
    const row = document.createElement("div");
    row.className = "problem";
    row.textContent = `● ${nameOf(problem.path)}: ${describeProblem(problem)}`;
    list.append(row);
  }

  element("graph").textContent = JSON.stringify(saveGraph(graph), null, 2);
  (element("undo") as HTMLButtonElement).disabled = !store.canUndo();
  (element("redo") as HTMLButtonElement).disabled = !store.canRedo();
}

element("undo").addEventListener("click", () => store.undo());
element("redo").addEventListener("click", () => store.redo());

store.subscribe((batch) => renderPanels(batch.graph));
renderPanels(store.getGraph());
