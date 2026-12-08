import { compile, formatCommand, type CompileResult } from "@lovely-nodes/adapter-ffmpeg";
import { emptyGraph, nameOf, saveGraph, validate, type Graph, type Path } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA, describeProblem, loadSceneFile, mountEditor, type EditorData } from "@lovely-nodes/editor";
import { buildSampleGraph } from "./build-graph.js";
import { browserChooseFile } from "./choose-file.js";
import { describeCompileProblem, describeCompileWarning, describeSceneLoadFailure } from "./describe.js";
import { adapterProblemsOf } from "./compile-problems.js";
import { commandSegments } from "./fused-filters.js";
import { downloadText, onFilePicked } from "./graph-file.js";
import { asksForSave, persistSession, restoreSession, sceneFileText, type KeyValueStorage } from "./persistence.js";
import { recomputeNow, type SliderUpdate } from "./recompute.js";
import { playgroundNodeIcon } from "./icons.js";
import { playgroundTools } from "./tools.js";
import { playgroundTypes } from "./types.js";
import { displayNodeOf, shownNodeCaption } from "./viewer.js";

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
/**
 * Core's store holds the graph; the editor store beside it holds positions,
 * boxes and notes, navigation, selection and the one undo history (ADR 0019).
 * The network view and the Parameter panel draw it and send it intents.
 */
const { store, editorStore } = mountEditor({
  network: element("network"),
  parms: element("parms"),
  graph: restored.graph,
  types,
  data: restored.editor,
  tools: playgroundTools,
  nodeIcon: playgroundNodeIcon,
  chooseFile: browserChooseFile(document),
  // A change core refused: the view shows its note; the status line names what was tried and why.
  onRefused: (refusal) => showStatus(`${refusal.message}: ${refusal.action} (${refusal.error.type}).`, true),
});
/**
 * The toolbar's "Sliders update" choice: when the command is recomputed while
 * a slider or ladder is dragged. The editor changes the parm live either way.
 */
let sliderUpdate: SliderUpdate = "live";

/**
 * Swaps in a whole graph (a loaded scene, or New) with its editor data and
 * clears the editor history; the screens stay mounted. Nodes without a
 * position are auto-laid out and a network without a view is framed.
 */
function replaceScene(graph: Graph, data: EditorData): void {
  editorStore.replace(graph, data);
  persistNow();
}

// ---- persistence ----

let persistTimer: ReturnType<typeof setTimeout> | null = null;

function persistNow(): void {
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = null;
  const saved = persistSession(storage, store.getGraph(), editorStore.getData());
  element("storage").hidden = saved;
}

/** Storage is written once the changes settle: a drag or a pan changes the editor data on every move. */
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

/**
 * Compiles the display node of the current network (ADR 0019, "What the
 * viewer shows"). A network without a display node has nothing to compile;
 * compile's own default would fall back to the root's.
 */
function compileShown(graph: Graph, network: Path): CompileResult {
  const target = displayNodeOf(graph, network);
  const caption = shownNodeCaption(target);
  const captionView = element("command-node");
  captionView.textContent = caption === null ? "" : `: ${caption}`;
  if (target === undefined) return { ok: false, problems: [{ type: "no-target" }] };
  return compile(graph, types, { target, passes: !checkbox("no-passes").checked });
}

function renderPanels(graph: Graph, network: Path): void {
  const result = compileShown(graph, network);
  renderCommand(result);
  // What only the compiler knows goes onto the nodes: the editor marks them and lists it in the Parameter panel.
  editorStore.setProblems(adapterProblemsOf(result));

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
  button("undo").disabled = !editorStore.canUndo();
  button("redo").disabled = !editorStore.canRedo();
}

function showStatus(message: string, isError = false): void {
  const status = element("status");
  status.textContent = message;
  status.classList.toggle("problem", isError);
}

// ---- toolbar ----

button("undo").addEventListener("click", () => editorStore.undo());
button("redo").addEventListener("click", () => editorStore.redo());

button("new").addEventListener("click", () => {
  replaceScene(emptyGraph(), EMPTY_EDITOR_DATA);
  showStatus("New empty graph.");
});

button("save").addEventListener("click", () => {
  downloadText(document, "scene.json", sceneFileText(store.getGraph(), editorStore.getData()));
  showStatus("Saved scene.json.");
});

const parmUpdateSelect = element("parm-update");
if (!(parmUpdateSelect instanceof HTMLSelectElement)) throw new Error("#parm-update is not a select");
parmUpdateSelect.value = sliderUpdate;
parmUpdateSelect.addEventListener("change", () => {
  sliderUpdate = parmUpdateSelect.value === "release" ? "release" : "live";
});

const fileInput = element("file");
if (!(fileInput instanceof HTMLInputElement)) throw new Error("#file is not an input");
button("load").addEventListener("click", () => fileInput.click());
onFilePicked(
  fileInput,
  (text, fileName) => {
    const loaded = loadSceneFile(text, types);
    if (loaded.ok) {
      replaceScene(loaded.graph, loaded.editor);
      showStatus(`Loaded ${fileName}.`);
      return;
    }
    if (loaded.failed === "graph") {
      showStatus(`Could not load ${fileName}: ${describeSceneLoadFailure(loaded)}.`, true);
      return;
    }
    // The graph is fine but the editor section is not readable: open the graph, laid out afresh.
    replaceScene(loaded.graph, loaded.editor);
    showStatus(`Loaded the graph of ${fileName}, but not its editor data: ${describeSceneLoadFailure(loaded)}.`, true);
  },
  (message) => showStatus(message, true),
);

// ---- wiring ----

const currentNetwork = (): Path => editorStore.getState().navigation.network;
checkbox("no-passes").addEventListener("change", () => renderPanels(store.getGraph(), currentNetwork()));

// Any graph event (a flag:changed included) brings a new graph; network:changed a new current network.
// In "on release" mode nothing is recomputed while a gesture runs (`recomputeNow`).
let computed = { graph: store.getGraph(), network: currentNetwork() };
editorStore.subscribe((notification) => {
  const shown = { graph: notification.graph, network: notification.state.navigation.network, gestureRuns: notification.gesture !== null };
  if (recomputeNow(sliderUpdate, shown, computed)) {
    computed = { graph: shown.graph, network: shown.network };
    renderPanels(shown.graph, shown.network);
  }
  if (asksForSave(notification.events)) schedulePersist();
  if (notification.events.some((event) => event.type === "history:changed")) renderHistoryButtons();
});
window.addEventListener("pagehide", persistNow);

renderPanels(store.getGraph(), currentNetwork());
renderHistoryButtons();
if (restored.notice !== null) showStatus(restored.notice, true);
persistNow();
