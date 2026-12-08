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
import { nodeTypes } from "../adapter/index.js";
import { EMPTY_COOK_CACHE, EMPTY_STASH, type CookCache, type CookProblem, type GeometryStash } from "../cook/index.js";
import type { ElementClass } from "../geometry/index.js";
import { mountViewport } from "../viewport/index.js";
import { cookDisplay, type DisplayCook } from "./cookDisplay.js";
import { editorProblems } from "./editorProblems.js";
import { initialGraph } from "./initialGraph.js";
import { oncePerFrame } from "./oncePerFrame.js";
import { pressButton } from "./pressButton.js";
import { problemLines } from "./problemLines.js";
import { startingScene, type SceneNotice } from "./sceneFile.js";
import { mountSceneMenu, readAutosave } from "./sceneMenu.js";
import { spreadsheetTable } from "./spreadsheet.js";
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

const viewport = mountViewport(element("viewport"));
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
let cookedGraph: Graph | undefined;
let cookedNetwork: Path | undefined;
let shownClass: ElementClass = "point";

function drawSheet(): void {
  const bar = make("div", "sheet-bar");
  for (const { elementClass, label } of CLASSES) {
    const button = make("button", elementClass === shownClass ? "active" : undefined, label);
    button.type = "button";
    button.addEventListener("click", () => {
      shownClass = elementClass;
      drawSheet();
    });
    bar.append(button);
  }

  const geometry = cooked?.geometry;
  if (cooked === undefined || geometry === undefined) {
    bar.append(make("span", "sheet-title", cooked?.display === undefined ? "no display node" : `${cooked.display}: nothing to show`));
    sheet.replaceChildren(bar);
    return;
  }
  const table = spreadsheetTable(geometry, shownClass);
  const counts = `${geometry.points.count} points, ${geometry.vertices.count} vertices, ${geometry.primitives.count} primitives`;
  bar.append(make("span", "sheet-title", `${cooked.node ?? cooked.display ?? ""} · ${counts}`));

  const head = make("tr");
  for (const column of table.columns) head.append(make("th", undefined, column));
  const body = make("tbody");
  for (const row of table.rows) {
    const tr = make("tr");
    for (const cell of row) tr.append(make("td", undefined, cell));
    body.append(tr);
  }
  const tableElement = make("table");
  tableElement.append(make("thead"), body);
  tableElement.tHead?.append(head);

  const children: HTMLElement[] = [bar, tableElement];
  if (table.rows.length < table.total) {
    children.push(make("div", "sheet-note", `showing the first ${table.rows.length} of ${table.total} rows`));
  }
  sheet.replaceChildren(...children);
}

function drawProblems(): void {
  const children: HTMLElement[] = [make("div", "panel-title", "Problems")];
  const lines = problemLines([...(cooked?.problems ?? []), ...pressProblems]);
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
  const logs = cooked?.logs ?? [];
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
  onParmPress: (press) => {
    const outcome = pressButton(editorStore.getGraph(), press, cache, stash);
    if (outcome === undefined) return;
    storeStash(stash, outcome.stash);
    stash = outcome.stash;
    cache = outcome.cache;
    // The stash changed, not the graph: cook again even though the graph is the same.
    update(editorStore.getGraph(), editorStore.getState().navigation.network, { force: true });
    pressProblems = outcome.problems;
    showProblems();
  },
});

/**
 * Cooks again only when the graph or the current network changed; selection, layout and
 * view changes do not cook. After every cook the editor gets the whole list of problems
 * (empty when clean): host problems are not part of the graph, so they are set each time.
 */
function update(graph: Graph, network: Path, { force = false } = {}): void {
  if (!force && graph === cookedGraph && network === cookedNetwork) return;
  cookedGraph = graph;
  cookedNetwork = network;
  cooked = cookDisplay(graph, network, cache, stash);
  cache = cooked.cache;
  pressProblems = [];
  viewport.show(cooked.geometry);
  drawSheet();
  showProblems();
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
  editorStore.setProblems(editorProblems([...(cooked?.problems ?? []), ...pressProblems]));
  drawProblems();
}

// Cook live, at most once a frame (ADR 0009): a parm slider drag sets the parm on every
// pointer step, and only the latest graph is cooked.
const requestCook = oncePerFrame((callback) => requestAnimationFrame(callback));
editorStore.subscribe(() => requestCook(() => update(editorStore.getGraph(), editorStore.getState().navigation.network)));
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
update(editorStore.getGraph(), editorStore.getState().navigation.network);
