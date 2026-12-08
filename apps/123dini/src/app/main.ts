// The application edge: mounts the lovely-nodes editor and the viewport, cooks the
// display node of the current network whenever the graph or the network changes,
// shows the result in the viewport, the spreadsheet and the problems panel, and hands
// the cook's problems to the editor.
// It also restores the autosaved scene and the stored stash before the first cook,
// and mounts the New / Open / Save menu (ADR 0012).
// Decisions live in the pure modules beside this one (cookDisplay, pressButton,
// spreadsheetTable, problemLines, editorProblems, sceneFile, stashChanges); this file
// only wires them to the DOM.
import type { Graph, Path } from "@lovely-nodes/core";
import { mountEditor } from "@lovely-nodes/editor";
import { nodeTypes, operationOf } from "../adapter/index.js";
import { cook, EMPTY_COOK_CACHE, EMPTY_STASH, type CookCache, type CookProblem, type GeometryStash } from "../cook/index.js";
import type { ElementClass, Geometry } from "../geometry/index.js";
import { mountViewport, type ComponentSelection, type SelectionCommand } from "../viewport/index.js";
import { cookDisplay, cookSheet, sheetTarget, shownReports, type DisplayCook } from "./cookDisplay.js";
import { editorProblems } from "./editorProblems.js";
import { initialGraph } from "./initialGraph.js";
import { oncePerFrame } from "./oncePerFrame.js";
import { pressButton } from "./pressButton.js";
import { problemLines } from "./problemLines.js";
import { startingScene, type SceneNotice } from "./sceneFile.js";
import { mountSceneMenu, readAutosave } from "./sceneMenu.js";
import { selectionNode } from "./selectionNode.js";
import { groupMenuItems, groupMenuSource } from "./groupMenu.js";
import { acceptSelector, cancelMadeNode, selectorStart, selectorTarget, type SelectorTarget } from "./selector.js";
import { spreadsheetTable, visibleRows } from "./spreadsheet.js";
import { hasChanges, stashChanges } from "./stashChanges.js";
import { openStashStorage, type StashStorage } from "./stashStorage.js";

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
    const target = selectorTarget(editorStore.getGraph(), state.navigation.network, state.selection.current, cooked?.display);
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

/** What the app tells the user about the scene: autosave, Open, stash storage (ADR 0012). */
let sceneNotices: readonly SceneNotice[] = [];

// Geometry File Cache nodes save and load by Cache Name (ADR 0008), kept in IndexedDB
// (ADR 0012). Loaded before the first cook, so a loading File Cache finds its geometry.
const stashStorage: StashStorage | undefined = await openStashStorage("123dini").catch(() => undefined);
let stash: GeometryStash = (await stashStorage?.load().catch(() => undefined)) ?? EMPTY_STASH;
if (stashStorage === undefined) {
  sceneNotices = [{ severity: "warning", text: "Browser storage is unavailable: File Cache contents will be lost on reload." }];
}

let cache: CookCache = EMPTY_COOK_CACHE;
/** Why the last button press did nothing; shown with the cook's problems until the next edit. */
let pressProblems: readonly CookProblem[] = [];
let cooked: DisplayCook | undefined;
/** What the spreadsheet shows: the selected node's cook, or `cooked` itself (ADR 0010). */
let sheetCooked: DisplayCook | undefined;
let cookedGraph: Graph | undefined;
let cookedNetwork: Path | undefined;
let sheetSelected: Path | null = null;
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

  const shown = sheetCooked;
  const geometry = shown?.geometry;
  sheetBody = undefined;
  if (shown === undefined || geometry === undefined) {
    bar.append(make("span", "sheet-title", shown?.display === undefined ? "no display node" : `${shown.display}: nothing to show`));
    sheet.replaceChildren(bar);
    return;
  }
  const header = spreadsheetTable(geometry, shownClass, { start: 0, count: 0 });
  const counts = `${geometry.points.count} points, ${geometry.vertices.count} vertices, ${geometry.primitives.count} primitives`;
  const which = shown === cooked ? "" : " (selected)";
  bar.append(make("span", "sheet-title", `${shown.node ?? shown.display ?? ""}${which} · ${counts}`));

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
  const geometry = sheetCooked?.geometry;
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
  const reports = shownReportsNow();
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
  parmMenuItems: (path, parm) => {
    const graph = editorStore.getGraph();
    const source = groupMenuSource(graph, path, parm);
    if (source === undefined) return [];
    const input = cook(graph, source.input, cache, operationOf, stash);
    cache = input.cache;
    return input.geometry === undefined ? [] : groupMenuItems(input.geometry, source.classes);
  },
  onParmPress: (press) => {
    const outcome = pressButton(editorStore.getGraph(), press, cache, stash);
    if (outcome === undefined) return;
    storeStash(stash, outcome.stash);
    stash = outcome.stash;
    cache = outcome.cache;
    // The stash changed, not the graph: cook again even though the graph is the same.
    updateFromStore({ force: true });
    pressProblems = outcome.problems;
    showProblems();
  },
});

/**
 * Cooks the display node again only when the graph or the current network changed;
 * the selected node (the spreadsheet's) also when the selection changed. Layout and
 * view changes do not cook. After every cook the editor gets the whole list of problems
 * (empty when clean): host problems are not part of the graph, so they are set each time.
 */
function update(graph: Graph, network: Path, selected: Path | null, { force = false } = {}): void {
  const graphChanged = force || graph !== cookedGraph || network !== cookedNetwork || cooked === undefined;
  if (!graphChanged && selected === sheetSelected) return;
  if (graphChanged || cooked === undefined) {
    cookedGraph = graph;
    cookedNetwork = network;
    cooked = cookDisplay(graph, network, cache, stash);
    cache = cooked.cache;
    pressProblems = [];
    // While a selector is on, the viewport keeps showing its node's input, until the node goes.
    if (selecting !== undefined && graph.nodes[selecting.target.path] === undefined) {
      selecting = undefined;
      viewport.endSelector();
    }
    if (selecting === undefined) viewport.show(cooked.geometry);
  }
  sheetSelected = selected;
  sheetCooked = cookSheet(graph, { ...cooked, cache }, sheetTarget(graph, network, selected, cooked.display), stash);
  if (sheetCooked.display !== cooked.display) cache = sheetCooked.cache;
  else sheetCooked = cooked;
  drawSheet();
  showProblems();
}

function shownReportsNow(): ReturnType<typeof shownReports> {
  if (cooked === undefined) return { problems: [], logs: [] };
  return shownReports(cooked, sheetCooked ?? cooked);
}

/**
 * Delete or G over the viewport: a Blast or a Group after the display node, placed
 * under it and selected (ADR 0013), its pattern the picks so far; then its selector
 * starts (ADR 0016). Two history entries: the node, its place.
 */
function makeSelectionNode(command: SelectionCommand, selection: ComponentSelection): void {
  const display = cooked?.display;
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

/** Shows the target's input in the viewport and starts picking from what its pattern names now. */
function startSelector(target: SelectorTarget, madeAfter?: Path): void {
  const graph = editorStore.getGraph();
  const input = cook(graph, target.input, cache, operationOf, stash);
  cache = input.cache;
  if (input.geometry === undefined) return;
  selecting = madeAfter === undefined ? { target, geometry: input.geometry } : { target, geometry: input.geometry, madeAfter };
  viewport.show(input.geometry);
  viewport.startSelector(selectorStart(graph, target, input.geometry));
}

/** Enter writes the picks into the node; Esc leaves it as it was, or removes the node G or Delete made. */
function endSelector(accepted: boolean, picked: ComponentSelection): void {
  const ended = selecting;
  selecting = undefined;
  viewport.show(cooked?.geometry);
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

/** Writes what changed in the stash to IndexedDB; a failed write is a scene notice. */
function storeStash(before: GeometryStash, after: GeometryStash): void {
  const changes = stashChanges(before, after);
  if (stashStorage === undefined || !hasChanges(changes)) return;
  stashStorage.apply(changes).catch(() => {
    sceneNotices = [...sceneNotices, { severity: "warning", text: "The File Cache could not be stored in the browser: it will be lost on reload." }];
    drawProblems();
  });
}

function showProblems(): void {
  editorStore.setProblems(editorProblems([...shownReportsNow().problems, ...pressProblems]));
  drawProblems();
}

// Cook live, at most once a frame (ADR 0009): a parm slider drag sets the parm on every
// pointer step, and only the latest graph is cooked.
const requestCook = oncePerFrame((callback) => requestAnimationFrame(callback));
editorStore.subscribe(() => requestCook(updateFromStore));
mountSceneMenu({
  menu: element("menu"),
  editorStore,
  name: autosaved.name,
  edited: autosaved.edited,
  onNotices: (notices) => {
    sceneNotices = notices;
    drawProblems();
  },
});
updateFromStore();
