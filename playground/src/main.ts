import { compile, ffmpegTypes, formatCommand } from "@lovely-nodes/adapter-ffmpeg";
import { createStore, nameOf, saveGraph, validate, type Command, type Graph, type Path, type Problem } from "@lovely-nodes/core";
import { mountNetworkView } from "@lovely-nodes/editor";
import { buildSampleGraph } from "./build-graph.js";

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

const store = createStore({ graph: buildSampleGraph(), types: ffmpegTypes });
mountNetworkView({ element: element("network"), store, types: ffmpegTypes });

function describeProblem(problem: Problem): string {
  switch (problem.type) {
    case "empty-input":
      return `input ${problem.input} is empty`;
    case "port-type-mismatch":
      return `input ${problem.input} gets ${problem.portType}, accepts ${problem.accepts.join(" | ")}`;
    case "port-out-of-range":
      return `no ${problem.port} ${problem.index}`;
    case "unknown-node-type":
      return `unknown node type ${problem.nodeType}`;
    case "undeclared-parm":
      return `undeclared parm ${problem.parm}`;
    case "invalid-menu-token":
      return `${problem.parm}: "${String(problem.value)}" is not a menu item`;
    case "bypass-type-mismatch":
      return `bypassed, but ${problem.inputType} in and ${problem.outputType} out`;
  }
}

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

/** Sample edits to watch the view follow events; real editing arrives with #23 and #24. */
function firstHflip(): Path | undefined {
  return Object.keys(store.getGraph().nodes)
    .filter((path) => nameOf(path).startsWith("hflip1") || nameOf(path).startsWith("flipped"))
    .sort()[0];
}

function run(commands: readonly Command[]): void {
  const result = store.dispatch(commands);
  if (!result.ok) console.warn("command failed", result.error);
}

element("undo").addEventListener("click", () => store.undo());
element("redo").addEventListener("click", () => store.redo());
element("toggle-bypass").addEventListener("click", () => {
  const path = firstHflip();
  const node = path === undefined ? undefined : store.getGraph().nodes[path];
  if (path === undefined || node === undefined) return;
  run([{ type: "flag/set", path, flag: "bypass", value: node.flags.bypass !== true }]);
});
element("rename").addEventListener("click", () => {
  const path = firstHflip();
  if (path === undefined) return;
  run([{ type: "node/rename", path, name: nameOf(path) === "hflip1" ? "flipped" : "hflip1" }]);
});
element("delete").addEventListener("click", () => {
  if (store.getGraph().nodes["/hflip3"] !== undefined) run([{ type: "node/delete", path: "/hflip3" }]);
});

store.subscribe((batch) => renderPanels(batch.graph));
renderPanels(store.getGraph());
