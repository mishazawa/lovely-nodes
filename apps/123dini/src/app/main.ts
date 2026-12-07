// The application edge: mounts the lovely-nodes editor next to the viewport and the
// spreadsheet and wires them together. For now only the editor, over an empty graph.
import { coreNodeTypes, createRegistry, emptyGraph } from "@lovely-nodes/core";
import { mountEditor } from "@lovely-nodes/editor";

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`#${id} is missing from index.html`);
  return found;
}

mountEditor({
  network: element("network"),
  parms: element("parms"),
  graph: emptyGraph(),
  types: createRegistry([...coreNodeTypes]),
});
