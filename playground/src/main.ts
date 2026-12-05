import { compile, ffmpegTypes, formatCommand } from "@lovely-nodes/adapter-ffmpeg";
import { buildTestsrcHflip } from "./build-graph.js";

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

const graph = buildTestsrcHflip();
// No display flag is set yet (stage 1 issue #16), so the target is explicit.
const result = compile(graph, ffmpegTypes, { target: "/hflip1" });

const commandView = element("command");
if (result.ok) {
  commandView.textContent = formatCommand(result.args);
} else {
  commandView.classList.add("problem");
  commandView.textContent = JSON.stringify(result.problems, null, 2);
}
element("graph").textContent = JSON.stringify(graph, null, 2);
