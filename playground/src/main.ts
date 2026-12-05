import { compile, ffmpegTypes, formatCommand } from "@lovely-nodes/adapter-ffmpeg";
import { buildTestsrcHflip } from "./build-graph.js";

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

const graph = buildTestsrcHflip();
// The target defaults to the display node of the root network.
const result = compile(graph, ffmpegTypes);

const commandView = element("command");
if (result.ok) {
  commandView.textContent = formatCommand(result.args);
} else {
  commandView.classList.add("problem");
  commandView.textContent = JSON.stringify(result.problems, null, 2);
}
element("graph").textContent = JSON.stringify(graph, null, 2);
