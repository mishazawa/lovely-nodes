// The application edge: mounts the lovely-nodes editor and the viewport, has the cook
// worker (ADR 0020) cook the display node of the current network whenever the graph or
// the network changes, shows the result in the viewport, the spreadsheet and the
// problems panel, and hands the cook's problems to the editor.
// It also restores the autosaved scene and mounts the New / Open / Save menu (ADR 0012);
// the worker loads and stores the stash.
// Decisions live in the pure modules beside this one (cookSession, selector,
// spreadsheetTable, problemLines, editorProblems, sceneFile); this file only wires
// them to the DOM.
import type { Graph, Path } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA, mountEditor } from "@lovely-nodes/editor";
import { nodeTypes, operationOf } from "../adapter/index.js";
import type { CookLog, CookProblem } from "../cook/index.js";
import type { ElementClass, Geometry } from "../geometry/index.js";
import { mountViewport, type ComponentSelection, type SelectionCommand } from "../viewport/index.js";
import { startCookWorker } from "./cookClient.js";
import type { CookReply, NodeMenus, SentGeometry } from "./cookProtocol.js";
import { editorProblems } from "./editorProblems.js";
import { initialGraph } from "./initialGraph.js";
import { LOOP_TOOLS } from "./loopTools.js";
import { oncePerFrame } from "./oncePerFrame.js";
import { opensFile } from "./pressButton.js";
import { mountHelpDialog } from "./helpDialog.js";
import { problemLines } from "./problemLines.js";
import { startingScene, type SceneNotice } from "./sceneFile.js";
import { mountSceneMenu, readAutosave } from "./sceneMenu.js";
import { selectionNode } from "./selectionNode.js";
import { acceptSelector, cancelMadeNode, selectorStart, selectorTarget, type SelectorTarget } from "./selector.js";
import { spreadsheetTable, visibleRows } from "./spreadsheet.js";

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`#${id} is missing from index.html`);
  return found;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const CLASSES: readonly { readonly elementClass: ElementClass; readonly label: string }[] = [
  { elementClass: "point", label: "Points" },
  { elementClass: "vertex", label: "Vertices" },
  { elementClass: "primitive", label: "Primitives" },
  { elementClass: "detail", label: "Detail" },
];

const viewport = mountViewport(element("viewport"), {
  onSelectionCommand: makeSelectionNode,
  onEnter: () => {
    const state = editorStore.getState();
    const target = selectorTarget(editorStore.getGraph(), state.navigation.network, state.selection.current, shown?.display);
    if (target !== undefined) startSelector(target);
  },
  onSelectorEnd: endSelector,
});

/**
 * The selector that is on (ADR 0016): its node, the input geometry the viewport shows
 * meanwhile, and, when G or Delete made the node, the node that had the display flag.
 */
let selecting: { readonly target: SelectorTarget; readonly geometry: Geometry; readonly madeAfter?: Path } | undefined;
const sheet = element("sheet");
const problemsPanel = element("problems");

const help = mountHelpDialog();

/** How many scenes were opened (New, Open) since the page loaded: the worker drops locked geometry of the one before (ADR 0022). */
let sceneCount = 0;

/** Set when a scene was opened: the next display geometry drawn is framed in the viewport. */
let frameViewportNext = false;

/** What the app tells the user about the scene: autosave, Open, stash storage (ADR 0012). */
let sceneNotices: readonly SceneNotice[] = [];

// The cook, the cook cache and the stash (File Cache's geometry, kept in IndexedDB,
// ADR 0008 and 0012) live in the worker; it tells the app when storage fails.
const cookWorker = startCookWorker((notice) => {
  sceneNotices = [...sceneNotices, notice];
  drawProblems();
});

/** The last cook as the app shows it: the display node's and the spreadsheet's geometry, problems, logs, the selected node's group menus. */
type Shown = {
  readonly display: Path | undefined;
  readonly displayGeometry: Geometry | undefined;
  /** The spreadsheet's node (ADR 0010), and the node whose geometry that is. */
  readonly sheet: Path | undefined;
  readonly sheetNode: Path | undefined;
  readonly sheetGeometry: Geometry | undefined;
  readonly problems: readonly CookProblem[];
  readonly logs: readonly CookLog[];
  readonly menus: NodeMenus | undefined;
};

let shown: Shown | undefined;
/** The geometry of the last cook reply by key: what the worker counts on the app holding. */
let held = new Map<number, Geometry>();
/** The key of the display geometry the viewport draws; undefined while a selector shows another. */
let drawnKey: number | undefined;
/** Why the last button press did nothing; shown with the cook's problems until the next edit. */
let pressProblems: readonly CookProblem[] = [];
let cookedGraph: Graph | undefined;
let cookedNetwork: Path | undefined;
let sheetSelected: Path | null = null;
/** A cook request is with the worker; another waits for its reply (only the latest state is cooked). */
let cooking = false;
let cookAgain: { force: boolean } | undefined;
/** Ask the worker to send everything again with the next cook: after a selector, or a failed request. */
let freshNext = false;
let shownClass: ElementClass = "point";
/** The height of one spreadsheet row in pixels; `.sheet tbody tr` in style.css matches it. */
const SHEET_ROW_HEIGHT = 18;
let sheetBody: HTMLTableSectionElement | undefined;
let sheetColumnCount = 1;

function drawSheet(): void {
  const bar = make("div", "sheet-bar");
  for (const { elementClass, label } of CLASSES) {
    const button = make("button", elementClass === shownClass ? "active" : undefined, label);
    button.type = "button";
    button.addEventListener("click", () => {
      shownClass = elementClass;
      sheet.scrollTop = 0;
      drawSheet();
    });
    bar.append(button);
  }

  const geometry = shown?.sheetGeometry;
  sheetBody = undefined;
  if (shown === undefined || geometry === undefined) {
    bar.append(make("span", "sheet-title", shown?.sheet === undefined ? "no display node" : `${shown.sheet}: nothing to show`));
    sheet.replaceChildren(bar);
    return;
  }
  const header = spreadsheetTable(geometry, shownClass, { start: 0, count: 0 });
  const counts = `${geometry.points.count} points, ${geometry.vertices.count} vertices, ${geometry.primitives.count} primitives`;
  const which = shown.sheet === shown.display ? "" : " (selected)";
  bar.append(make("span", "sheet-title", `${shown.sheetNode ?? shown.sheet ?? ""}${which} · ${counts}`));

  const head = make("tr");
  for (const column of header.columns) head.append(make("th", undefined, column));
  const tableElement = make("table");
  const thead = make("thead");
  thead.append(head);
  sheetBody = make("tbody");
  sheetColumnCount = header.columns.length;
  tableElement.append(thead, sheetBody);
  sheet.replaceChildren(bar, tableElement);
  drawSheetRows();
}

/** Builds only the rows in view, with spacers above and below that keep the scroll height. */
function drawSheetRows(): void {
  const geometry = shown?.sheetGeometry;
  if (sheetBody === undefined || geometry === undefined) return;
  const total = spreadsheetTable(geometry, shownClass, { start: 0, count: 0 }).total;
  const window = visibleRows(sheet.scrollTop, sheet.clientHeight, SHEET_ROW_HEIGHT, total);
  const table = spreadsheetTable(geometry, shownClass, window);
  const rows: HTMLElement[] = [spacer(table.start * SHEET_ROW_HEIGHT)];
  for (const row of table.rows) {
    const tr = make("tr");
    for (const cell of row) tr.append(make("td", undefined, cell));
    rows.push(tr);
  }
  rows.push(spacer((table.total - table.start - table.rows.length) * SHEET_ROW_HEIGHT));
  sheetBody.replaceChildren(...rows);
}

function spacer(height: number): HTMLElement {
  const tr = make("tr", "sheet-spacer");
  const td = make("td");
  td.colSpan = sheetColumnCount;
  tr.style.height = `${height}px`;
  tr.append(td);
  return tr;
}

const requestSheetRows = oncePerFrame((callback) => requestAnimationFrame(callback));
sheet.addEventListener("scroll", () => requestSheetRows(drawSheetRows));

function drawProblems(): void {
  const children: HTMLElement[] = [make("div", "panel-title", "Problems")];
  const reports = { problems: shown?.problems ?? [], logs: shown?.logs ?? [] };
  const lines = problemLines([...reports.problems, ...pressProblems]);
  if (lines.length === 0 && sceneNotices.length === 0) children.push(make("div", "dim", "none"));
  for (const notice of sceneNotices) {
    const row = make("div", `problem ${notice.severity}`);
    row.append(make("span", "path", "scene"), make("span", undefined, notice.text));
    children.push(row);
  }
  for (const line of lines) {
    const row = make("div", `problem ${line.severity}`);
    row.append(make("span", "path", line.path), make("span", undefined, line.text));
    children.push(row);
  }
  children.push(make("div", "panel-title", "printf"));
  const logs = reports.logs;
  if (logs.length === 0) children.push(make("div", "dim", "nothing printed"));
  for (const log of logs) {
    children.push(make("div", "path", log.path));
    children.push(make("pre", "log", log.lines.join("\n")));
  }
  problemsPanel.replaceChildren(...children);
}

const autosaved = readAutosave();
const starting = startingScene(autosaved.text, nodeTypes, () => initialGraph(nodeTypes));
sceneNotices = [...sceneNotices, ...starting.notices];

const { editorStore } = mountEditor({
  network: element("network"),
  parms: element("parms"),
  graph: starting.graph,
  data: starting.editor,
  types: nodeTypes,
  // Ready-made For-Each loops in the Tab menu (ADR 0021).
  tools: LOOP_TOOLS,
  // The worker lists the selected node's group menus with each cook (groupMenu.ts).
  parmMenuItems: (path, parm) => (shown?.menus?.path === path ? (shown.menus.items[parm] ?? []) : []),
  onParmPress: (press) => {
    if (opensFile(editorStore.getGraph(), press)) {
      openGeometryFile(press.path);
      return;
    }
    cookWorker.press(editorStore.getGraph(), press).then((outcome) => {
      if (!outcome.handled) return;
      // The stash changed, not the graph: cook again even though the graph is the same.
      updateFromStore({ force: true });
      pressProblems = outcome.problems;
      showProblems();
    }, cookFailed);
  },
});

/** Fits the current network's nodes in the network view, as H does. */
function frameNetwork(): void {
  const { width, height } = element("network").getBoundingClientRect();
  if (width > 0 && height > 0) editorStore.dispatch({ type: "view/frame", size: { width, height } });
}

// A scene started without saved editor data (the first visit) has no view yet: frame its nodes.
if (starting.editor === EMPTY_EDITOR_DATA) frameNetwork();

/**
 * A File node's Open File…: the picked file is read into the stash by the worker, and
 * the node's Geometry File set to its name. What was skipped shows on the node.
 */
function openGeometryFile(path: Path): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".obj";
  input.addEventListener("change", () => {
    const picked = input.files?.[0];
    if (picked === undefined) return;
    void picked
      .text()
      .then((text) => cookWorker.importFile(picked.name, text))
      .then((reply) => {
        if (reply.read && editorStore.getGraph().nodes[path] !== undefined) {
          editorStore.dispatch({ type: "graph/edit", commands: [{ type: "parm/set", path, parm: "file", value: picked.name }] });
        }
        // The stash changed even when the name did not: cook again.
        updateFromStore({ force: true });
        pressProblems = reply.problems.map((message) => ({ path, severity: reply.read ? "warning" : "error", message }));
        showProblems();
      }, cookFailed);
  });
  input.click();
}

/**
 * Has the worker cook the display node again only when the graph or the current network
 * changed, or the selected node (the spreadsheet's) when the selection changed. Layout
 * and view changes do not cook. One request at a time: what changes meanwhile is cooked
 * when the reply is in, the latest state only.
 */
function update(graph: Graph, network: Path, selected: Path | null, { force = false } = {}): void {
  const edited = graph !== cookedGraph || network !== cookedNetwork;
  if (!force && !edited && selected === sheetSelected && shown !== undefined) return;
  if (cooking) {
    cookAgain = { force: force || (cookAgain?.force ?? false) };
    return;
  }
  cookedGraph = graph;
  cookedNetwork = network;
  sheetSelected = selected;
  if (edited) pressProblems = [];
  cooking = true;
  const fresh = freshNext;
  freshNext = false;
  cookWorker
    .cook(graph, network, selected, fresh, sceneCount)
    .then(showCook, cookFailed)
    .finally(() => {
      cooking = false;
      const again = cookAgain;
      cookAgain = undefined;
      if (again !== undefined) updateFromStore(again);
    });
}

/**
 * A cook reply: the viewport draws the display geometry when it is new, the spreadsheet
 * and the problems are drawn again. After every cook the editor gets the whole list of
 * problems (empty when clean): host problems are not part of the graph, so they are set each time.
 */
function showCook(reply: CookReply): void {
  const displayGeometry = receive(reply.displayGeometry);
  const sheetGeometry = receive(reply.sheetGeometry);
  held = new Map();
  for (const [sent, geometry] of [[reply.displayGeometry, displayGeometry], [reply.sheetGeometry, sheetGeometry]] as const) {
    if (sent !== undefined && geometry !== undefined) held.set(sent.key, geometry);
  }
  shown = { display: reply.display, displayGeometry, sheet: reply.sheet, sheetNode: reply.sheetNode, sheetGeometry, problems: reply.problems, logs: reply.logs, menus: reply.menus };
  // While a selector is on, the viewport keeps showing its node's input, until the node goes.
  if (selecting !== undefined && editorStore.getGraph().nodes[selecting.target.path] === undefined) {
    selecting = undefined;
    viewport.endSelector();
  }
  const key = reply.displayGeometry?.key;
  if (selecting === undefined && (key !== drawnKey || key === undefined)) {
    viewport.show(displayGeometry, reply.displayGeometry?.buffers);
    drawnKey = key;
    if (frameViewportNext && displayGeometry !== undefined) {
      frameViewportNext = false;
      viewport.frame();
    }
  }
  if (reply.templateLines !== undefined) viewport.showTemplate(reply.templateLines);
  drawSheet();
  showProblems();
}

/** The geometry a reply names: sent with it, or held from the last reply. */
function receive(sent: SentGeometry | undefined): Geometry | undefined {
  if (sent === undefined) return undefined;
  return sent.geometry ?? held.get(sent.key);
}

/** A request the worker could not answer: said in the problems panel; the next cook starts afresh. */
function cookFailed(error: unknown): void {
  freshNext = true;
  sceneNotices = [...sceneNotices, { severity: "error", text: `The cook failed: ${error instanceof Error ? error.message : String(error)}` }];
  drawProblems();
}

/**
 * Delete or G over the viewport: a Blast or a Group after the display node, placed
 * under it and selected (ADR 0013), its pattern the picks so far; then its selector
 * starts (ADR 0016). Two history entries: the node, its place.
 */
function makeSelectionNode(command: SelectionCommand, selection: ComponentSelection): void {
  const display = shown?.display;
  if (display === undefined) return;
  const network = editorStore.getState().navigation.network;
  const made = selectionNode(editorStore.getGraph(), network, display, command, selection);
  const result = editorStore.dispatch({ type: "graph/edit", commands: made.commands });
  if (!result.ok) return;
  const at = editorStore.getData().layout[display];
  if (at !== undefined) editorStore.dispatch({ type: "layout/move", positions: { [made.path]: { x: at.x, y: at.y + NODE_SPACING } } });
  editorStore.dispatch({ type: "selection/set", nodes: [made.path] });
  const target = selectorTarget(editorStore.getGraph(), network, made.path, undefined);
  if (target !== undefined) startSelector(target, display);
}

/** Shows the target's input in the viewport, once the worker has cooked it, and starts picking from what its pattern names now. */
function startSelector(target: SelectorTarget, madeAfter?: Path): void {
  const graph = editorStore.getGraph();
  cookWorker.geometry(graph, target.input).then((input) => {
    if (input.geometry === undefined || editorStore.getGraph().nodes[target.path] === undefined) return;
    selecting = madeAfter === undefined ? { target, geometry: input.geometry } : { target, geometry: input.geometry, madeAfter };
    viewport.show(input.geometry, input.buffers);
    drawnKey = undefined;
    viewport.startSelector(selectorStart(graph, target, input.geometry));
  }, cookFailed);
}

/** Enter writes the picks into the node; Esc leaves it as it was, or removes the node G or Delete made. */
function endSelector(accepted: boolean, picked: ComponentSelection): void {
  const ended = selecting;
  selecting = undefined;
  // Back to the display geometry: the worker sends its buffers again.
  freshNext = true;
  updateFromStore({ force: true });
  viewport.select({ type: picked.type, elements: [] });
  if (ended === undefined) return;
  const graph = editorStore.getGraph();
  if (accepted) {
    const commands = acceptSelector(graph, ended.target, picked);
    if (commands.length > 0) editorStore.dispatch({ type: "graph/edit", commands });
  } else if (ended.madeAfter !== undefined && graph.nodes[ended.madeAfter] !== undefined) {
    editorStore.dispatch({ type: "graph/edit", commands: cancelMadeNode(ended.target.path, ended.madeAfter) });
    editorStore.dispatch({ type: "selection/set", nodes: [ended.madeAfter] });
  }
}

/** How far below the display node a node made from a selection goes, in network units. */
const NODE_SPACING = 80;

function updateFromStore(options: { readonly force?: boolean } = {}): void {
  const state = editorStore.getState();
  update(editorStore.getGraph(), state.navigation.network, state.selection.current, options);
}

function showProblems(): void {
  editorStore.setProblems(editorProblems([...(shown?.problems ?? []), ...pressProblems]));
  drawProblems();
}

// Cook live, at most once a frame (ADR 0009): a parm slider drag sets the parm on every
// pointer step, and only the latest graph is cooked.
const requestCook = oncePerFrame((callback) => requestAnimationFrame(callback));
editorStore.subscribe(() => requestCook(updateFromStore));
mountSceneMenu({
  menu: element("menu"),
  onReplaced: (how) => {
    sceneCount++;
    // An example comes with node positions but no view: fit it in.
    if (how === "example") frameNetwork();
    // Another scene's geometry is elsewhere: the viewport frames it once it is cooked.
    if (how !== "new") frameViewportNext = true;
  },
  exportGeometry: () => shown?.displayGeometry,
  onHelp: () => {
    const current = editorStore.getState().selection.current;
    const node = current === null ? undefined : editorStore.getGraph().nodes[current];
    help.show(node === undefined ? undefined : operationOf(node.type)?.declaration);
  },
  editorStore,
  name: autosaved.name,
  edited: autosaved.edited,
  onNotices: (notices) => {
    sceneNotices = notices;
    drawProblems();
  },
});
updateFromStore();
