// The application edge: mounts the panes, the lovely-nodes editor, the viewport, the
// spreadsheet and the problems panel, and connects them. The cook worker (ADR 0020)
// cooks the display node of the current network whenever the graph or the network
// changes (cookLoop.ts); the reply is shown in the viewport, the spreadsheet
// (sheetView.ts) and the problems panel (problemsView.ts), and its problems go to the
// editor. Delete, G and Enter over the viewport go to the selectors (selectorFlow.ts).
// It also restores the autosaved scene and mounts the New / Open / Save menu (ADR 0012);
// the worker loads and stores the stash.
import type { Path } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA, mountEditor } from "@lovely-nodes/editor";
import { nodeTypes, operationOf } from "../adapter/index.js";
import type { CookLog, CookProblem } from "../cook/index.js";
import type { Geometry } from "../geometry/index.js";
import { mountViewport } from "../viewport/index.js";
import { startCookWorker } from "./cookClient.js";
import { createCookLoop } from "./cookLoop.js";
import type { CookReply, NodeMenus } from "./cookProtocol.js";
import { element } from "./dom.js";
import { editorProblems } from "./editorProblems.js";
import { mountHelpDialog } from "./helpDialog.js";
import { initialGraph } from "./initialGraph.js";
import { LOOP_TOOLS } from "./loopTools.js";
import { oncePerFrame } from "./oncePerFrame.js";
import { mountPanes } from "./panes.js";
import { opensFile } from "./pressButton.js";
import { mountProblemsView } from "./problemsView.js";
import { startingScene } from "./sceneFile.js";
import { mountSceneMenu, readAutosave } from "./sceneMenu.js";
import { createSelectorFlow } from "./selectorFlow.js";
import { mountSheetView } from "./sheetView.js";

mountPanes();

const viewport = mountViewport(element("viewport"), {
  onSelectionCommand: (command, selection) => selector.makeSelectionNode(command, selection),
  onEnter: () => selector.enter(),
  onSelectorEnd: (accepted, picked) => selector.end(accepted, picked),
});

const sheet = mountSheetView(element("sheet"), (picked) => {
  if (!selector.active()) viewport.select(picked);
});

const help = mountHelpDialog();

/** How many scenes were opened (New, Open) since the page loaded: the worker drops locked geometry of the one before (ADR 0022). */
let sceneCount = 0;

/** Set when a scene was opened: the next display geometry drawn is framed in the viewport. */
let frameViewportNext = false;

// The cook, the cook cache and the stash (File Cache's geometry, kept in IndexedDB,
// ADR 0008 and 0012) live in the worker; it tells the app when storage fails.
const cookWorker = startCookWorker((notice) => problems.addNotice(notice));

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
/** The key of the display geometry the viewport draws; undefined while a selector shows another. */
let drawnKey: number | undefined;
/** Why the last button press did nothing; shown with the cook's problems until the next edit. */
let pressProblems: readonly CookProblem[] = [];

const autosaved = readAutosave();
const starting = startingScene(autosaved.text, nodeTypes, () => initialGraph(nodeTypes));
const problems = mountProblemsView(element("problems"), element("status"), starting.notices, () => ({
  problems: [...(shown?.problems ?? []), ...pressProblems],
  logs: shown?.logs ?? [],
}));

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
      cook.update({ force: true });
      pressProblems = outcome.problems;
      showProblems();
    }, cookFailed);
  },
});

const cook = createCookLoop({
  client: cookWorker,
  current: () => {
    const state = editorStore.getState();
    return { graph: editorStore.getGraph(), network: state.navigation.network, selected: state.selection.current };
  },
  hasShown: () => shown !== undefined,
  scene: () => sceneCount,
  onEdited: () => {
    pressProblems = [];
  },
  onCooked: showCook,
  onFailed: cookFailed,
});

const selector = createSelectorFlow({
  editorStore,
  viewport,
  client: cookWorker,
  display: () => shown?.display,
  onInputShown: () => {
    drawnKey = undefined;
  },
  onEnded: () => {
    // Back to the display geometry: the worker sends its buffers again.
    cook.sendAllNext();
    cook.update({ force: true });
  },
  onFailed: cookFailed,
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
        cook.update({ force: true });
        pressProblems = reply.problems.map((message) => ({ path, severity: reply.read ? "warning" : "error", message }));
        showProblems();
      }, cookFailed);
  });
  input.click();
}

/**
 * A cook reply: the viewport draws the display geometry when it is new, the spreadsheet
 * and the problems are drawn again. After every cook the editor gets the whole list of
 * problems (empty when clean): host problems are not part of the graph, so they are set each time.
 */
function showCook(reply: CookReply, displayGeometry: Geometry | undefined, sheetGeometry: Geometry | undefined): void {
  shown = { display: reply.display, displayGeometry, sheet: reply.sheet, sheetNode: reply.sheetNode, sheetGeometry, problems: reply.problems, logs: reply.logs, menus: reply.menus };
  // While a selector is on, the viewport keeps showing its node's input, until the node goes.
  selector.dropIfGone(editorStore.getGraph());
  const key = reply.displayGeometry?.key;
  if (!selector.active() && (key !== drawnKey || key === undefined)) {
    viewport.show(displayGeometry, reply.displayGeometry?.buffers);
    drawnKey = key;
    if (frameViewportNext && displayGeometry !== undefined) {
      frameViewportNext = false;
      viewport.frame();
    }
  }
  if (reply.templateLines !== undefined) viewport.showTemplate(reply.templateLines);
  sheet.draw(shown);
  showProblems();
}

/** A request the worker could not answer: said in the problems panel; the next cook starts afresh. */
function cookFailed(error: unknown): void {
  cook.sendAllNext();
  problems.addNotice({ severity: "error", text: `The cook failed: ${error instanceof Error ? error.message : String(error)}` });
}

function showProblems(): void {
  editorStore.setProblems(editorProblems([...(shown?.problems ?? []), ...pressProblems]));
  problems.draw();
}

// Cook live, at most once a frame (ADR 0009): a parm slider drag sets the parm on every
// pointer step, and only the latest graph is cooked.
const requestCook = oncePerFrame((callback) => requestAnimationFrame(callback));
editorStore.subscribe(() => requestCook(() => cook.update()));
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
  onNotices: (notices) => problems.setNotices(notices),
});
cook.update();
