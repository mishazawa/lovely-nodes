import { compile, formatCommand, type CompileResult } from "@lovely-nodes/adapter-ffmpeg";
import { createStore, emptyGraph, loadGraph, nameOf, saveGraph, validate, type Graph } from "@lovely-nodes/core";
import {
  createEditorHistory,
  describeProblem,
  mountNetworkView,
  mountParmPanel,
  type NetworkView,
  type ParmPanel,
  type ParmUpdate,
} from "@lovely-nodes/editor";
import { buildSampleGraph } from "./build-graph.js";
import { describeCompileProblem, describeCompileWarning, describeLoadErrors } from "./describe.js";
import { commandSegments } from "./fused-filters.js";
import { FRESH_EDITOR_STATE, type EditorState } from "./editor-state.js";
import { downloadText, onFilePicked } from "./graph-file.js";
import { persistSession, restoreSession, type KeyValueStorage } from "./persistence.js";
import { playgroundTypes } from "./types.js";

const types = playgroundTypes;
/** Quiet time after the last change before the session is written to storage. */
const PERSIST_DELAY_MS = 150;

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

function checkbox(id: string): HTMLInputElement {
  const found = element(id);
  if (!(found instanceof HTMLInputElement)) throw new Error(`#${id} is not an input`);
  return found;
}

function button(id: string): HTMLButtonElement {
  const found = element(id);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`#${id} is not a button`);
  return found;
}

/** `localStorage`, or `null` where even reading the property throws (e.g. storage disabled). */
function browserStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = browserStorage();
const restored = restoreSession(storage, types, buildSampleGraph);
const store = createStore({ graph: restored.graph, types });
/** The one undo history for graph and layout (ADR 0013); the network view and the panel dispatch through it. */
const history = createEditorHistory(store);
const networkElement = element("network");

type Editor = { readonly network: NetworkView; readonly panel: ParmPanel };
/** The toolbar's "Sliders update" choice; kept across a remount. */
let parmUpdate: ParmUpdate = "live";
let editor: Editor = mountEditor(restored.editor);

/**
 * Mounts the network view and the Parameter panel in the stored network; positions
 * not in `state` are auto-laid out, and a network without a stored view is framed.
 */
function mountEditor(state: EditorState): Editor {
  const network = mountNetworkView({
    element: networkElement,
    store,
    history,
    types,
    layout: state.layout,
    navigation: state.navigation,
  });
  const panel = mountParmPanel({
    element: element("parms"),
    store,
    history,
    types,
    selection: network,
    parmUpdate,
    onExtractSubnet: (path) => network.extractSubnet(path),
  });
  return { network, panel };
}

/**
 * Swaps in a whole graph (a loaded file, or New): clears the editor history and
 * starts the editor afresh, so every node is auto-laid out and the view frames
 * the network.
 */
function replaceGraph(graph: Graph): void {
  editor.panel.destroy();
  editor.network.destroy();
  store.replace(graph);
  history.clear();
  editor = mountEditor(FRESH_EDITOR_STATE);
  persistNow();
}

// ---- persistence ----

let persistTimer: ReturnType<typeof setTimeout> | null = null;

function persistNow(): void {
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = null;
  const saved = persistSession(storage, store.getGraph(), {
    layout: editor.network.getLayout(),
    navigation: editor.network.getNavigation(),
  });
  element("storage").hidden = saved;
}

/**
 * Layout, view and current network change without store events (drag, pan, zoom,
 * H, entering or leaving a subnet), so storage is written after any input settles.
 */
function schedulePersist(): void {
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = setTimeout(persistNow, PERSIST_DELAY_MS);
}

// ---- panels below the network ----

/** The ffmpeg command with fused filters highlighted, and one line per fused filter naming the nodes it replaces. */
function renderCommand(result: CompileResult): void {
  const commandView = element("command");
  const fusedView = element("fused");
  commandView.classList.toggle("problem", !result.ok);
  fusedView.replaceChildren();
  if (!result.ok) {
    commandView.textContent = `Can't compile:\n${result.problems.map(describeCompileProblem).join("\n")}`;
    return;
  }
  commandView.replaceChildren();
  for (const segment of commandSegments(formatCommand(result.args), result.sourceMap)) {
    if (segment.origins === undefined) {
      commandView.append(segment.text);
      continue;
    }
    const mark = document.createElement("span");
    mark.className = "fused";
    mark.textContent = segment.text;
    mark.title = `Fused from ${segment.origins.map(nameOf).join(", ")}`;
    commandView.append(mark);
  }
  for (const [instance, source] of Object.entries(result.sourceMap)) {
    if (source.origins === undefined) continue;
    const row = document.createElement("div");
    const name = document.createElement("span");
    name.className = "fused-name";
    name.textContent = instance;
    row.append(name, ` ← ${source.origins.map(nameOf).join(", ")}`);
    fusedView.append(row);
  }
}

function renderPanels(graph: Graph): void {
  const result = compile(graph, types, { passes: !checkbox("no-passes").checked });
  renderCommand(result);

  const problems = validate(graph, types);
  // Compile problems of the compiler's own (a concat size mismatch) aren't validate's; list them too.
  const compileOnly = result.ok ? [] : result.problems.filter((problem) => problem.type === "stream-mismatch");
  const warnings = result.ok ? result.warnings : [];
  const list = element("problems");
  list.replaceChildren();
  const addRow = (className: string, text: string): void => {
    const row = document.createElement("div");
    row.className = className;
    row.textContent = text;
    list.append(row);
  };
  if (problems.length === 0 && compileOnly.length === 0 && warnings.length === 0) addRow("muted", "No problems.");
  for (const problem of problems) addRow("problem", `● ${nameOf(problem.path)}: ${describeProblem(problem)}`);
  for (const problem of compileOnly) addRow("problem", `● ${describeCompileProblem(problem)}`);
  for (const warning of warnings) addRow("warning", `▲ ${describeCompileWarning(warning)}`);

  element("graph").textContent = JSON.stringify(saveGraph(graph), null, 2);
}

function renderHistoryButtons(): void {
  button("undo").disabled = !history.canUndo();
  button("redo").disabled = !history.canRedo();
}

function showStatus(message: string, isError = false): void {
  const status = element("status");
  status.textContent = message;
  status.classList.toggle("problem", isError);
}

// ---- toolbar ----

button("undo").addEventListener("click", () => history.undo());
button("redo").addEventListener("click", () => history.redo());

button("new").addEventListener("click", () => {
  replaceGraph(emptyGraph());
  showStatus("New empty graph.");
});

button("save").addEventListener("click", () => {
  const text = `${JSON.stringify(saveGraph(store.getGraph()), null, 2)}\n`;
  downloadText(document, "graph.json", text);
  showStatus("Saved graph.json.");
});

const parmUpdateSelect = element("parm-update");
if (!(parmUpdateSelect instanceof HTMLSelectElement)) throw new Error("#parm-update is not a select");
parmUpdateSelect.value = parmUpdate;
parmUpdateSelect.addEventListener("change", () => {
  parmUpdate = parmUpdateSelect.value === "release" ? "release" : "live";
  editor.panel.setParmUpdate(parmUpdate);
});

const fileInput = element("file");
if (!(fileInput instanceof HTMLInputElement)) throw new Error("#file is not an input");
button("load").addEventListener("click", () => fileInput.click());
onFilePicked(
  fileInput,
  (text, fileName) => {
    const loaded = loadGraph(text, types);
    if (!loaded.ok) {
      showStatus(`Could not load ${fileName}: ${describeLoadErrors(loaded.errors)}.`, true);
      return;
    }
    replaceGraph(loaded.graph);
    showStatus(`Loaded ${fileName}.`);
  },
  (message) => showStatus(message, true),
);

// ---- wiring ----

checkbox("no-passes").addEventListener("change", () => renderPanels(store.getGraph()));

store.subscribe((batch) => {
  renderPanels(batch.graph);
  schedulePersist();
});
// The history changes after the store batch it records, and a node move changes it without one.
history.subscribe(() => {
  renderHistoryButtons();
  schedulePersist();
});
for (const type of ["pointerup", "wheel", "keyup", "click"] as const) {
  networkElement.addEventListener(type, schedulePersist, { passive: true });
}
window.addEventListener("pagehide", persistNow);

renderPanels(store.getGraph());
renderHistoryButtons();
if (restored.notice !== null) showStatus(restored.notice, true);
persistNow();
