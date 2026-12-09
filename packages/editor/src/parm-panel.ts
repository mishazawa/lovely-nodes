import {
  nameOf,
  referenceTargetPath,
  resolveNodePath,
  type FlagName,
  type HeldRampKey,
  type NodeTypeRef,
  type ParmValue,
  type Path,
} from "@lovely-nodes/core";
import {
  addRampKeyCommands,
  cssColour,
  rampCurvePoints,
  rampDragParms,
  rampGradientColours,
  rampPointKey,
  rampValueY,
  rampViewRange,
} from "./parm-ramp.js";
import { severityOf } from "./adapter-problem.js";
import { describeProblem } from "./describe-problem.js";
import type { EditorStore } from "./editor-store.js";
import type { Intent } from "./intents.js";
import { parmFieldText, type PanelEdit } from "./parm-edit.js";
import { parmContextMenu, type ParmMenuAction } from "./parm-context-menu.js";
import { openParmContextMenu, type ParmContextMenu } from "./parm-context-menu-dom.js";
import { colourPickCommands, swatchHex } from "./colour-swatch.js";
import { NODE_DROP_DATA, NODE_DROP_EVENT } from "./node-drop.js";
import { pickedNodePath } from "./node-picker.js";
import { openNodePicker } from "./node-picker-dom.js";
import { parmSetCommands, pastedParmValue, valueTemplateOf, valueWithoutExpression } from "./parm-paste.js";
import {
  parmPanelModel,
  type FolderMemory,
  type PanelFolder,
  type PanelInput,
  type PanelParm,
  type PanelRow,
  type PanelSlider,
  type ParmPanelModel,
} from "./parm-panel-model.js";
import { moveLadder, openLadder, type Ladder } from "./parm-ladder.js";
import { parmMenuRows, pickParmMenuItem, type ParmMenuItems } from "./parm-menu.js";
import { openParmMenu, type ParmMenu } from "./parm-menu-dom.js";
import { showLadder, type LadderOverlay } from "./parm-ladder-dom.js";
import { installParmPanelStyles } from "./parm-panel-styles.js";

export type ParmPanelOptions = {
  /** The element the panel fills; it gets the `ln-parm-panel` class. */
  readonly element: HTMLElement;
  /**
   * The editor store whose current node the panel shows; the panel redraws on
   * its notifications and sends each edit to it as an intent. The graph and
   * the node types come from it too.
   */
  readonly editorStore: EditorStore;
  /**
   * The host's choices for a `string` parm whose template has a `menu`
   * (ADR 0027), asked for each time its menu button is pressed. Without it
   * such a parm is drawn as a plain text field.
   */
  readonly parmMenuItems?: ParmMenuItems | undefined;
  /**
   * The host's value of the expression parm `parm` of the node at `path`
   * holds (#251), asked when Delete Expression replaces it with a plain value:
   * that value is kept when it is one of the parm's kind. Without it, or when
   * it returns undefined, the parm goes back to its default (the editor cannot
   * evaluate an expression).
   */
  readonly evaluateParm?: EvaluateParm | undefined;
  /**
   * The host's file chooser for a `string` parm whose template says `file`
   * (ADR 0037), asked each time its browse button is pressed; the library opens
   * no dialog itself. Without it such a parm is drawn as a plain text field.
   */
  readonly chooseFile?: ChooseFile | undefined;
};

/** The host's value of an expression a parm holds, or undefined when it has none. */
export type EvaluateParm = (path: Path, parm: string) => ParmValue | undefined;

/** What the browse button of a file parm asks the host (ADR 0037). */
export type FileChoiceRequest = {
  /** The node holding the parm. */
  readonly path: Path;
  readonly parm: string;
  /** The text the parm holds; empty when it holds an expression. */
  readonly current: string;
};

/**
 * The host's file chooser (ADR 0037): resolves to the path to store, or null
 * when the user cancelled. The pick is stored as a plain string, one undo entry.
 */
export type ChooseFile = (request: FileChoiceRequest) => Promise<string | null>;

export type ParmPanel = {
  /** Removes listeners and the panel's content; a slider or ladder drag under way is completed first. */
  readonly destroy: () => void;
};

/**
 * The panel's own slider or ladder drag while the editor store runs its parm
 * gesture: what the DOM keeps (the ladder's model and overlay, the controls
 * showing its value), never the value or the history.
 */
type LocalDrag =
  | { readonly kind: "slider" }
  | {
      /** A ramp key being dragged (ADR 0042): the editor redrawn in place as it moves, the panel not. */
      readonly kind: "ramp";
      readonly svg: SVGSVGElement;
      readonly ramp: RampPanelRow;
      readonly index: number;
      readonly range: readonly [number, number];
      readonly rect: DOMRect;
      keys: HeldRampKey[];
    }
  | {
      readonly kind: "ladder";
      ladder: Ladder;
      readonly overlay: LadderOverlay;
      readonly controls: readonly HTMLInputElement[];
    };

type RampPanelRow = Extract<PanelRow, { kind: "ramp" }>;

/** What the panel remembers per node type, none of it saved or undone. */
type PanelMemory = { tabs: Record<string, string>; open: Record<string, boolean>; rampKeys: Record<string, number> };

const SVG_NS = "http://www.w3.org/2000/svg";
/** The ramp editor's height: a float ramp's curve, a colour ramp's gradient strip with its keys below. */
const RAMP_HEIGHT = { float: 72, color: 40 } as const;
/** Space above and below a float ramp's curve, so a key at 0 or 1 is drawn whole. */
const RAMP_PAD = 6;
/** A colour ramp's gradient strip height; its keys sit below it. */
const RAMP_STRIP = 24;

/** One multi-line field's look kept across a redraw, by its `data-field`. */
type TextareaLook = {
  readonly field: string;
  readonly height: string;
  readonly scrollTop: number;
  readonly scrollLeft: number;
  /** The caret or selection, when the field has the focus. */
  readonly selection: readonly [number, number] | null;
};

/** Events that reach the page only once a menu's list is no longer showing (see `openMenu`). */
const MENU_PASSED_EVENTS = ["pointerdown", "pointermove", "keydown"] as const;

/** What Tab inserts in a multi-line field. */
const INDENT = "    ";
/** Lines a multi-line field shows before the user resizes it. */
const MULTILINE_ROWS = 6;

/**
 * The Parameter panel for the current node (with a note when more are
 * selected): name, flags, input sources, one field per parm template and the
 * node's problems (`validate`'s and the host's, ADR 0024; a parm one of them
 * names has its label in the problem or warning colour). A screen over the
 * editor store (ADR 0019, "Parameter panel"): redrawn from `parmPanelModel`
 * after every notification that changes the graph, the selection or the
 * host's problems; each edit is an intent (`parm/edit`,
 * `node/rename`, `flag/set`, `wire/reorder`, `subnet/extract`).
 * A `multiline` string parm is a `<textarea>`: Enter is a line break, Tab
 * indents, and the text is committed on blur or Ctrl/Cmd+Enter, one
 * `parm/edit` per edit.
 * Int and float parms get a slider beside the field, and a middle-button
 * press on such a field or its slider opens a ladder. Both are the editor
 * store's gesture: `parm/drag-start`, a `parm/drag-step` per changed value
 * (the parm changes at once), `parm/drag-end` on release; Esc, a pointer
 * cancel or the window losing focus is `gesture/cancel`. While its own drag
 * runs the panel is not redrawn, so the slider under the pointer stays in
 * place.
 *
 * A redraw replaces the panel's elements, so one made while the user moves on
 * from a field would take the element under the pointer or the Tab's target
 * away: the click and the focus would be lost. A field commits on `change`,
 * which fires just then, so redraws are put off (`scheduleRender`): to the
 * next task, and while a pointer is pressed on the panel until after its
 * release and click, and while a menu's list opened by a press may be showing
 * (`openMenu`) until it is picked from or left. The elements of that moment
 * still work: they act on the
 * node the panel shows, followed through a rename (`pathNow`).
 */
export function mountParmPanel(options: ParmPanelOptions): ParmPanel {
  const { element, editorStore } = options;
  const { types } = editorStore;
  const document = element.ownerDocument;
  const ownerWindow = document.defaultView;
  installParmPanelStyles(document);
  element.classList.add("ln-parm-panel");
  /** The panel's slider or ladder drag, while the editor store's parm gesture runs. */
  let local: LocalDrag | null = null;
  /** The path the panel's elements were built with: what their listeners hold. */
  let builtPath: Path | null = null;
  /** Where that node is now: `builtPath` followed through renames since the last redraw. */
  let shownPath: Path | null = null;
  /** A redraw is due. */
  let renderPending = false;
  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  /** A pointer is pressed on the panel: the redraw waits for its release and click. */
  let pressed = false;
  /**
   * The menu (`<select>`) whose list a press opened and which may still be
   * showing: a redraw would replace the element and close the list under the
   * pointer. The list is the browser's and tells the page nothing when it
   * closes without a pick, so the menu counts as open until it changes or
   * loses focus, or the page gets input a showing list would have taken (a
   * press or a key elsewhere, a pointer moving with no button down).
   */
  let openMenu: HTMLSelectElement | null = null;
  /** A string parm's host menu that is open, on `document.body`, and the parm it is for. */
  let parmMenu: { readonly menu: ParmMenu; readonly parm: string } | null = null;
  /** A parm's context menu that is open, on `document.body`. */
  let contextMenu: ParmContextMenu | null = null;
  /**
   * The toggle or menu parm whose expression is being typed (Alt+E or Edit
   * Expression): drawn as a text field until it commits, is left or Escape.
   */
  let expressionEditor: string | null = null;
  /**
   * The open tab of each row of tabs and the open or closed state of each
   * collapsible folder, per node type (ADR 0040): kept while the panel lives,
   * never saved or undone.
   */
  const folderMemories = new Map<NodeTypeRef, PanelMemory>();

  /** What the panel remembers of a node type: open tabs and folders (ADR 0040), each ramp's selected key (ADR 0042). */
  function folderMemoryOf(nodeType: NodeTypeRef): PanelMemory {
    let memory = folderMemories.get(nodeType);
    if (memory === undefined) {
      memory = { tabs: {}, open: {}, rampKeys: {} };
      folderMemories.set(nodeType, memory);
    }
    return memory;
  }

  function render(): void {
    renderPending = false;
    openMenu = null;
    const focused = focusedField();
    const graph = editorStore.getGraph();
    const selected = editorStore.getState().selection;
    const shownType = selected.current === null ? undefined : graph.nodes[selected.current]?.type;
    const memory = shownType === undefined ? undefined : folderMemoryOf(shownType);
    const folders: FolderMemory | undefined = memory;
    const model = parmPanelModel(graph, types, selected.current, editorStore.getProblems(), {
      folders,
      evaluateParm: options.evaluateParm,
      rampKeys: memory?.rampKeys,
    });
    const sameNode = model !== null && model.path === shownPath;
    // A host menu, a context menu and an expression being typed belong to the node they opened on.
    if (!sameNode) {
      parmMenu?.menu.close();
      contextMenu?.close();
      expressionEditor = null;
    }
    const textareas = sameNode ? textareaLooks() : [];
    const caret = sameNode ? focusedCaret() : null;
    builtPath = model?.path ?? null;
    shownPath = builtPath;
    const content = model === null ? emptyContent() : nodeContent(model);
    const more = selected.nodes.length - 1;
    if (model !== null && more > 0) content.splice(2, 0, moreSelectedNote(more));
    element.replaceChildren(...content);
    for (const look of textareas) restoreTextarea(look);
    if (focused === null) return;
    const field = element.querySelector<HTMLElement>(`[data-field="${focused}"]`);
    if (field === null) return;
    field.focus({ preventScroll: true });
    if (caret !== null && field instanceof HTMLInputElement && field.type === "text") field.setSelectionRange(caret[0], caret[1]);
  }

  /**
   * Asks for a redraw, made in the next task, or after the release (and
   * click) of a pointer pressed on the panel. By then a field being left has
   * committed and the focus is where the user put it, so both survive.
   */
  function scheduleRender(): void {
    renderPending = true;
    if (pressed || openMenu !== null || renderTimer !== null) return;
    renderTimer = setTimeout(flushRender, 0);
  }

  function flushRender(): void {
    renderTimer = null;
    // During its own drag the panel is not redrawn; `settle` redraws when it is over.
    if (!renderPending || pressed || openMenu !== null || local !== null) return;
    render();
  }

  /**
   * A press on the panel holds redraws back until its release. A press on a
   * menu opens its list instead, which may swallow the release: redraws wait
   * for the menu (`openMenu`).
   */
  function onPanelPress(event: PointerEvent): void {
    if (event.button === 0 && event.target instanceof HTMLSelectElement && !event.target.disabled) {
      openMenu = event.target;
      return;
    }
    pressed = true;
  }

  /** The menu's list is no longer showing: a redraw held back for it is made. */
  function menuClosed(): void {
    if (openMenu === null) return;
    openMenu = null;
    if (renderPending) scheduleRender();
  }

  /** The open menu was picked from or left. Its `change` commits the pick first, so the redraw shows it. */
  function onMenuDone(event: Event): void {
    if (event.target === openMenu) menuClosed();
  }

  /** Input a showing list would have taken reached the page: a press or a key outside the menu, or a pointer moving with no button down. */
  function onInputPastMenu(event: Event): void {
    if (openMenu === null || event.target === openMenu) return;
    if (event.type === "pointermove" && event instanceof PointerEvent && event.buttons !== 0) return;
    menuClosed();
  }

  /** The release, a pointer cancel or the window losing focus: a redraw held back is made after the click. */
  function onPanelRelease(event: Event): void {
    if (event.type === "blur") menuClosed();
    if (!pressed) return;
    pressed = false;
    if (renderPending) scheduleRender();
  }

  /**
   * `path` as a listener of the panel's elements holds it, where that node is
   * now: a rename since the last redraw (a name committed by the press on a
   * button) has moved it.
   */
  function pathNow(path: Path): Path {
    return path === builtPath && shownPath !== null ? shownPath : path;
  }

  /** The caret or selection of the focused one-line text field, which a redraw would lose. */
  function focusedCaret(): readonly [number, number] | null {
    const active = document.activeElement;
    if (!(active instanceof HTMLInputElement) || active.type !== "text" || !element.contains(active)) return null;
    const { selectionStart, selectionEnd } = active;
    return selectionStart === null || selectionEnd === null ? null : [selectionStart, selectionEnd];
  }

  /**
   * What a redraw of the same node would lose on its multi-line fields: the
   * height the user dragged it to, the scroll position and the caret.
   */
  function textareaLooks(): TextareaLook[] {
    const looks: TextareaLook[] = [];
    for (const area of element.querySelectorAll<HTMLTextAreaElement>("textarea[data-field]")) {
      looks.push({
        field: area.dataset["field"] ?? "",
        height: area.style.height,
        scrollTop: area.scrollTop,
        scrollLeft: area.scrollLeft,
        selection: area === document.activeElement ? [area.selectionStart, area.selectionEnd] : null,
      });
    }
    return looks;
  }

  function restoreTextarea(look: TextareaLook): void {
    const area = element.querySelector<HTMLTextAreaElement>(`textarea[data-field="${look.field}"]`);
    if (area === null) return;
    area.style.height = look.height;
    area.scrollTop = look.scrollTop;
    area.scrollLeft = look.scrollLeft;
    if (look.selection !== null) area.setSelectionRange(look.selection[0], look.selection[1]);
  }

  /** Keeps keyboard focus on the same field across a redraw. */
  function focusedField(): string | null {
    const active = document.activeElement;
    if (active === null || !element.contains(active) || !(active instanceof HTMLElement)) return null;
    return active.dataset["field"] ?? null;
  }

  function apply(builtFor: Path, edit: PanelEdit): void {
    const path = pathNow(builtFor);
    const before = editorStore.getGraph();
    editorStore.dispatch(intentOf(path, edit));
    // Nothing changed (the same value, text that is not a value, a refusal): show the stored value again.
    if (editorStore.getGraph() === before) scheduleRender();
  }

  function intentOf(path: Path, edit: PanelEdit): Intent {
    switch (edit.kind) {
      case "parm":
        return { type: "parm/edit", path, parm: edit.parm, input: edit.input };
      case "rename":
        return { type: "node/rename", path, name: edit.name };
      case "flag": {
        // Display moves by setting it elsewhere; clicking it on its holder does nothing.
        const on = editorStore.getGraph().nodes[path]?.flags[edit.flag] === true;
        return { type: "flag/set", path, flag: edit.flag, value: edit.flag === "display" ? true : !on };
      }
      case "reorder":
        return { type: "wire/reorder", path, input: edit.input, direction: edit.direction };
    }
  }

  function emptyContent(): HTMLElement[] {
    const hint = document.createElement("p");
    hint.className = "ln-panel-empty";
    hint.textContent = "Select a node to see its parms. Tab over the network opens the node menu.";
    return [hint];
  }

  /** The panel shows the current node only; this says how many others are selected. */
  function moreSelectedNote(count: number): HTMLElement {
    const note = document.createElement("p");
    note.className = "ln-panel-more";
    note.textContent = `${count} more selected`;
    return note;
  }

  function nodeContent(model: ParmPanelModel): HTMLElement[] {
    const title = document.createElement("h2");
    title.className = "ln-panel-title";
    title.textContent = model.name;
    // The type's label and its reference, e.g. "Flip Horizontal · ffmpeg::hflip::v1", then what it does.
    const type = document.createElement("p");
    type.className = "ln-panel-type";
    const typeLabel = document.createElement("span");
    typeLabel.className = "ln-panel-type-label";
    typeLabel.textContent = model.typeLabel;
    type.append(typeLabel, ` · ${model.nodeType}`);
    const header: HTMLElement[] = [title, type];
    if (model.description !== null) {
      const description = document.createElement("p");
      description.className = "ln-panel-description";
      description.textContent = model.description;
      header.push(description);
    }

    const table = document.createElement("table");
    table.append(row("Name", nameField(model)), row("Flags", ...flagButtons(model)));
    model.inputs.forEach((input, index) => {
      const fields = [inputSource(input)];
      if (input.multi && input.source !== null) fields.push(...reorderButtons(model.path, input));
      const inputRow = row(input.required ? `${input.label} *` : input.label, ...fields);
      showHelp(inputRow, input.label, input.help);
      if (index === 0) inputRow.classList.add("ln-section");
      table.append(inputRow);
    });
    const parmRows = model.rows.flatMap((panelRow) => parmTableRows(model.path, model.nodeType, panelRow, 0));
    parmRows[0]?.classList.add("ln-section");
    table.append(...parmRows);

    const content: HTMLElement[] = [...header, table];
    if (model.extractable) content.push(extractButton(model.path));
    if (model.problems.length > 0) {
      const problems = document.createElement("div");
      problems.className = "ln-panel-problems";
      for (const problem of model.problems) {
        const line = document.createElement("div");
        const warning = severityOf(problem) === "warning";
        line.className = warning ? "ln-panel-problem ln-panel-warning" : "ln-panel-problem";
        line.textContent = `${warning ? "▲" : "●"} ${describeProblem(problem)}`;
        problems.append(line);
      }
      content.push(problems);
    }
    return content;
  }

  /**
   * The table rows of one panel row, `depth` folders deep (ADR 0040): a row of
   * tabs or a folder's head, then the rows of the open tab or of the folder when
   * it is open, one level deeper; any other row is one table row.
   */
  function parmTableRows(path: Path, nodeType: NodeTypeRef, panelRow: PanelRow, depth: number): HTMLTableRowElement[] {
    let head: HTMLTableRowElement;
    let inside: readonly PanelRow[] = [];
    if (panelRow.kind === "ramp") {
      const heads = [rampRow(path, nodeType, panelRow), rampKeyHead(path, nodeType, panelRow)];
      for (const tableRow of heads) indent(tableRow, depth);
      return [...heads, ...panelRow.rows.flatMap((inner) => parmTableRows(path, nodeType, inner, depth))];
    }
    if (panelRow.kind === "tabs") {
      head = tabsRow(nodeType, panelRow);
      inside = panelRow.tabs.find((tab) => tab.open)?.rows ?? [];
    } else if (panelRow.kind === "folder") {
      head = folderHead(nodeType, panelRow.folder);
      if (panelRow.folder.open) inside = panelRow.folder.rows;
    } else {
      head = parmTableRow(path, panelRow);
    }
    indent(head, depth);
    return [head, ...inside.flatMap((inner) => parmTableRows(path, nodeType, inner, depth + 1))];
  }

  /** A row `depth` folders deep carries a line on its left, indented per level (ADR 0040). */
  function indent(tableRow: HTMLTableRowElement, depth: number): void {
    if (depth === 0) return;
    tableRow.classList.add("ln-in-folder");
    tableRow.style.setProperty("--ln-depth", String(depth));
  }

  /**
   * A ramp's editor (ADR 0042): the curve or gradient with its keys as handles.
   * A press on a key selects it and drags it (the parm gesture over its position,
   * and its value for a float ramp: live, one entry); a press elsewhere adds a key
   * there (one entry); Delete or Backspace removes the selected key, never the last.
   */
  function rampRow(path: Path, nodeType: NodeTypeRef, ramp: RampPanelRow): HTMLTableRowElement {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.classList.add("ln-ramp");
    if (ramp.disabled) svg.classList.add("ln-ramp-disabled");
    svg.setAttribute("height", String(RAMP_HEIGHT[ramp.ramp]));
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${ramp.label}: ${ramp.count.value === null ? 0 : String(ramp.count.value)} keys`);
    svg.dataset["field"] = `ramp-${ramp.name}`;
    if (!ramp.disabled) svg.setAttribute("tabindex", "0");
    drawRamp(svg, ramp, ramp.keys, rampViewRange(ramp.keys));
    if (!ramp.disabled) {
      svg.addEventListener("pointerdown", (event) => onRampPress(event, path, nodeType, ramp, svg));
      svg.addEventListener("keydown", (event) => {
        if (event.key !== "Delete" && event.key !== "Backspace") return;
        event.preventDefault();
        removeRampKey(path, nodeType, ramp);
      });
    }
    const wrapper = document.createElement("div");
    wrapper.className = "ln-ramp-wrapper";
    wrapper.append(svg);
    const tableRow = row(ramp.label, wrapper);
    tableRow.classList.add("ln-ramp-row");
    markSeverity(tableRow, ramp.severity);
    showHelp(tableRow, ramp.label, ramp.help);
    if (ramp.disabled) tableRow.classList.add("ln-parm-disabled");
    return tableRow;
  }

  /** Draws the curve or the gradient and the keys of `keys` into `svg`, replacing what it held. */
  function drawRamp(svg: SVGSVGElement, ramp: RampPanelRow, keys: readonly HeldRampKey[], range: readonly [number, number]): void {
    const height = RAMP_HEIGHT[ramp.ramp];
    const parts: SVGElement[] = [];
    const area = document.createElementNS(SVG_NS, "svg");
    area.setAttribute("x", "0");
    area.setAttribute("width", "100%");
    area.setAttribute("preserveAspectRatio", "none");
    if (ramp.ramp === "float") {
      area.setAttribute("y", String(RAMP_PAD));
      area.setAttribute("height", String(height - 2 * RAMP_PAD));
      area.setAttribute("viewBox", "0 0 1 1");
      const curve = document.createElementNS(SVG_NS, "polyline");
      curve.classList.add("ln-ramp-curve");
      curve.setAttribute("points", rampCurvePoints(keys, range));
      curve.setAttribute("vector-effect", "non-scaling-stroke");
      area.append(curve);
    } else {
      const colours = rampGradientColours(keys);
      area.setAttribute("y", "0");
      area.setAttribute("height", String(RAMP_STRIP));
      area.setAttribute("viewBox", `0 0 ${String(colours.length)} 1`);
      colours.forEach((colour, cell) => {
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("x", String(cell));
        rect.setAttribute("width", "1.05");
        rect.setAttribute("height", "1");
        rect.setAttribute("fill", colour);
        area.append(rect);
      });
    }
    parts.push(area);
    for (const key of keys) {
      const handle = document.createElementNS(SVG_NS, "circle");
      handle.classList.add("ln-ramp-key");
      if (key.index === ramp.selected) handle.classList.add("ln-ramp-key-selected");
      handle.dataset["key"] = String(key.index);
      handle.setAttribute("cx", `${String(Math.min(Math.max(key.pos, 0), 1) * 100)}%`);
      const value = key.value;
      const y = typeof value === "number" ? RAMP_PAD + rampValueY(value, range) * (height - 2 * RAMP_PAD) : RAMP_STRIP + (height - RAMP_STRIP) / 2;
      handle.setAttribute("cy", String(y));
      handle.setAttribute("r", "5");
      if (typeof value !== "number") handle.setAttribute("fill", cssColour(value));
      parts.push(handle);
    }
    svg.replaceChildren(...parts);
  }

  function onRampPress(event: PointerEvent, path: Path, nodeType: NodeTypeRef, ramp: RampPanelRow, svg: SVGSVGElement): void {
    if (event.button !== 0 || local !== null) return;
    event.preventDefault();
    svg.focus({ preventScroll: true });
    const rect = svg.getBoundingClientRect();
    const range = rampViewRange(ramp.keys);
    const key = event.target instanceof Element ? event.target.getAttribute("data-key") : null;
    const memory = folderMemoryOf(nodeType);
    if (key !== null) {
      const index = Number(key);
      memory.rampKeys[ramp.name] = index;
      drawRamp(svg, { ...ramp, selected: index }, ramp.keys, range);
      const drag: LocalDrag = { kind: "ramp", svg, ramp: { ...ramp, selected: index }, index, range, rect, keys: [...ramp.keys] };
      if (!startDrag(drag, path, rampDragParms(ramp.name, ramp.ramp, index))) return;
      document.addEventListener("pointermove", onRampMove);
      document.addEventListener("pointerup", onRampUp);
      return;
    }
    const point = rampPoint(event, rect, ramp.ramp, range);
    const count = typeof ramp.count.value === "number" ? ramp.count.value : 0;
    memory.rampKeys[ramp.name] = count + 1;
    const commands = addRampKeyCommands(pathNow(path), { name: ramp.name, ramp: ramp.ramp, keys: ramp.keys, count }, point.pos, point.value);
    editorStore.dispatch({ type: "graph/edit", commands });
  }

  /** The key a pointer in the ramp editor means, from the editor's box at the press. */
  function rampPoint(event: PointerEvent, rect: DOMRect, kind: "float" | "color", range: readonly [number, number]): { pos: number; value: number } {
    const x = rect.width === 0 ? 0 : (event.clientX - rect.left) / rect.width;
    const inner = rect.height - 2 * RAMP_PAD;
    const y = kind === "float" && inner > 0 ? (event.clientY - rect.top - RAMP_PAD) / inner : 0.5;
    return rampPointKey(x, y, range);
  }

  function onRampMove(event: PointerEvent): void {
    if (local === null || local.kind !== "ramp") return;
    const drag = local;
    const point = rampPoint(event, drag.rect, drag.ramp.ramp, drag.range);
    drag.keys = drag.keys.map((key) =>
      key.index !== drag.index ? key : { ...key, pos: point.pos, value: drag.ramp.ramp === "float" ? point.value : key.value },
    );
    drawRamp(drag.svg, drag.ramp, drag.keys, drag.range);
    const inputs = drag.ramp.ramp === "float" ? [String(point.pos), String(point.value)] : [String(point.pos)];
    editorStore.dispatch({ type: "parm/drag-step", inputs });
  }

  function onRampUp(event: PointerEvent): void {
    if (event.button === 0) endDrag();
  }

  /** Removes the selected key (`multiparm/remove`, one entry); the last key stays. */
  function removeRampKey(path: Path, nodeType: NodeTypeRef, ramp: RampPanelRow): void {
    const count = typeof ramp.count.value === "number" ? ramp.count.value : 0;
    if (ramp.disabled || count <= 1 || ramp.selected === 0) return;
    folderMemoryOf(nodeType).rampKeys[ramp.name] = Math.max(1, ramp.selected - 1);
    editorStore.dispatch({ type: "graph/edit", commands: [{ type: "multiparm/remove", path: pathNow(path), parm: ramp.name, index: ramp.selected }] });
  }

  /** The selected key's head: its number of all, the previous and next key, and remove. */
  function rampKeyHead(path: Path, nodeType: NodeTypeRef, ramp: RampPanelRow): HTMLTableRowElement {
    const count = typeof ramp.count.value === "number" ? ramp.count.value : 0;
    const number = document.createElement("span");
    number.className = "ln-instance-number";
    number.textContent = count === 0 ? "No keys" : `Key ${String(ramp.selected)} of ${String(count)}`;
    const step = (key: string, text: string, title: string, to: number): HTMLButtonElement => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ln-multi-button";
      button.textContent = text;
      button.title = title;
      button.dataset["field"] = `ramp-${ramp.name}-${key}`;
      button.disabled = to < 1 || to > count;
      button.addEventListener("click", () => {
        folderMemoryOf(nodeType).rampKeys[ramp.name] = to;
        scheduleRender();
      });
      return button;
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ln-multi-button";
    remove.textContent = "×";
    remove.title = "Remove this key";
    remove.dataset["field"] = `ramp-${ramp.name}-remove`;
    remove.disabled = ramp.disabled || count <= 1;
    remove.addEventListener("click", () => removeRampKey(path, nodeType, ramp));
    const head = row(
      "",
      step("previous", "‹", "Previous key", ramp.selected - 1),
      number,
      step("next", "›", "Next key", ramp.selected + 1),
      remove,
    );
    head.classList.add("ln-ramp-key-head");
    return head;
  }

  /** A row of tabs (ADR 0040): one button per folder; a click opens it and the panel remembers it for the node type. */
  function tabsRow(nodeType: NodeTypeRef, panelRow: Extract<PanelRow, { kind: "tabs" }>): HTMLTableRowElement {
    const bar = document.createElement("div");
    bar.className = "ln-tabs";
    bar.setAttribute("role", "tablist");
    for (const tab of panelRow.tabs) {
      const button = folderButton(tab, "ln-tab");
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(tab.open));
      if (tab.open) button.classList.add("ln-tab-open");
      button.addEventListener("click", () => {
        folderMemoryOf(nodeType).tabs[panelRow.key] = tab.name;
        scheduleRender();
      });
      bar.append(button);
    }
    return wideRow(bar, "ln-tabs-row");
  }

  /** A folder's head (ADR 0040): a collapsible one's button opens or closes it, a simple one's title stays. */
  function folderHead(nodeType: NodeTypeRef, folder: PanelFolder): HTMLTableRowElement {
    if (folder.style !== "collapsible") {
      const title = document.createElement("span");
      title.className = "ln-folder-title";
      title.textContent = folder.label;
      if (folder.help !== null) title.title = folder.help;
      markFolderSeverity(title, folder);
      return wideRow(title, "ln-folder-head ln-folder-simple");
    }
    const button = folderButton(folder, "ln-folder-toggle");
    button.textContent = `${folder.open ? "▾" : "▸"} ${folder.label}`;
    button.setAttribute("aria-expanded", String(folder.open));
    button.addEventListener("click", () => {
      folderMemoryOf(nodeType).open[folder.name] = !folder.open;
      scheduleRender();
    });
    return wideRow(button, "ln-folder-head");
  }

  function folderButton(folder: PanelFolder, className: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = folder.label;
    button.dataset["field"] = `folder-${folder.name}`;
    if (folder.help !== null) button.title = folder.help;
    markFolderSeverity(button, folder);
    return button;
  }

  /** A closed folder must not hide a problem: its tab or head takes the colour of the worst one inside. */
  function markFolderSeverity(element: HTMLElement, folder: PanelFolder): void {
    if (folder.severity !== null) element.classList.add(folder.severity === "error" ? "ln-folder-error" : "ln-folder-warning");
  }

  /** A row whose one cell spans the label and field columns. */
  function wideRow(content: HTMLElement, className: string): HTMLTableRowElement {
    const tr = document.createElement("tr");
    tr.className = className;
    const cell = document.createElement("td");
    cell.colSpan = 2;
    cell.append(content);
    tr.append(cell);
    return tr;
  }

  /** One row of the parm table (ADR 0029): a parm, a tuple, a multiparm's count or an instance head. */
  function parmTableRow(path: Path, panelRow: Exclude<PanelRow, { kind: "tabs" | "folder" | "ramp" }>): HTMLTableRowElement {
    switch (panelRow.kind) {
      case "parm":
        return parmRow(path, panelRow.parm);
      case "count": {
        const countRow = parmRow(path, panelRow.parm);
        countRow.classList.add("ln-multi-count");
        countRow.cells[1]?.append(...countButtons(path, panelRow.parm));
        return countRow;
      }
      case "instance":
        return instanceRow(path, panelRow.multi, panelRow.index, panelRow.disabled);
      case "tuple":
        return tupleRow(path, panelRow);
    }
  }

  function parmRow(path: Path, parm: PanelParm): HTMLTableRowElement {
    // A button carries its label itself, as in Houdini; its label cell stays empty.
    const parmRow = parm.kind === "button" ? row("", buttonField(path, parm)) : row(parm.label, parmField(path, parm));
    if (parm.kind !== "button") parmRow.addEventListener("contextmenu", (event) => openParmActions(event, path, parm.name, parm.disabled));
    markSeverity(parmRow, parm.severity);
    if (parm.kind !== "button") showHelp(parmRow, parm.label, parm.help);
    if (parm.disabled) parmRow.classList.add("ln-parm-disabled");
    if (parm.multiline) parmRow.classList.add("ln-multiline");
    return parmRow;
  }

  function markSeverity(tableRow: HTMLTableRowElement, severity: PanelParm["severity"]): void {
    if (severity !== null) tableRow.classList.add(severity === "error" ? "ln-parm-error" : "ln-parm-warning");
  }

  /**
   * A tuple (ADR 0029): one text field per component side by side, each its own
   * parm (`tx`, `ty`, `tz`): typed into, laddered and right-clicked alone.
   */
  function tupleRow(path: Path, tuple: Extract<PanelRow, { kind: "tuple" }>): HTMLTableRowElement {
    const fields = tuple.parms.map((parm) => tupleComponent(path, parm));
    const wrapper = document.createElement("span");
    wrapper.className = "ln-tuple";
    wrapper.append(...fields);
    if (tuple.color) wrapper.append(colourSwatch(path, tuple));
    const tupleRow = row(tuple.label, wrapper);
    markSeverity(tupleRow, tuple.severity);
    if (tuple.parms.every((parm) => parm.disabled)) tupleRow.classList.add("ln-tuple-disabled");
    showHelp(tupleRow, tuple.label, tuple.help);
    return tupleRow;
  }

  /**
   * A colour's swatch (ADR 0036): the browser's colour input, showing the red,
   * green and blue the components hold; a pick sets them in one `graph/edit`, so
   * one undo entry, when the picker is closed (`change`), never while it is open.
   */
  function colourSwatch(path: Path, tuple: Extract<PanelRow, { kind: "tuple" }>): HTMLInputElement {
    const swatch = document.createElement("input");
    swatch.type = "color";
    swatch.className = "ln-swatch";
    swatch.value = swatchHex(tuple.parms.map((parm) => parm.value ?? 0));
    swatch.title = "Pick a colour";
    swatch.dataset["field"] = `swatch-${tuple.name}`;
    swatch.disabled = tuple.parms.some((parm) => parm.readOnly);
    swatch.addEventListener("change", () => {
      const commands = colourPickCommands(editorStore.getGraph(), types, pathNow(path), tuple.name, swatch.value);
      if (commands !== null) editorStore.dispatch({ type: "graph/edit", commands });
    });
    return swatch;
  }

  function tupleComponent(path: Path, parm: PanelParm): HTMLElement {
    const input = document.createElement("input");
    input.type = "text";
    input.spellcheck = false;
    input.className = parm.expression === null ? "ln-tuple-component" : "ln-tuple-component ln-expression";
    input.value = fieldText(parm);
    const field = editableField(path, parm, input);
    input.addEventListener("contextmenu", (event) => {
      event.stopPropagation();
      openParmActions(event, path, parm.name, parm.disabled);
    });
    if (parm.expression === null) {
      input.addEventListener("pointerdown", (event) => onLadderPress(event, path, parm, [input]));
      input.addEventListener("mousedown", preventMiddle);
      input.addEventListener("auxclick", preventMiddle);
    }
    return field;
  }

  /**
   * A multiparm count's + (one instance more, at the end), − (the last one
   * less) and Clear (none): each one `parm/set` of the count, one undo entry.
   */
  function countButtons(path: Path, parm: PanelParm): HTMLElement[] {
    const count = typeof parm.value === "number" ? parm.value : 0;
    const buttons = [
      { key: "add", text: "+", title: "Add an instance at the end", to: count + 1 },
      { key: "remove", text: "−", title: "Remove the last instance", to: count - 1 },
      { key: "clear", text: "Clear", title: "Remove every instance", to: 0 },
    ];
    return buttons.map(({ key, text, title, to }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ln-multi-button";
      button.textContent = text;
      button.title = title;
      button.disabled = parm.readOnly || to < 0 || to === count;
      button.dataset["field"] = `count-${key}-${parm.name}`;
      button.addEventListener("click", () => setParm(pathNow(path), parm.name, to));
      return button;
    });
  }

  /**
   * The head of a multiparm instance: its number, then insert (a new instance
   * here, this one and the later ones moving up) and remove (`multiparm/insert`,
   * `multiparm/remove`; references to the renumbered parms follow).
   */
  function instanceRow(path: Path, multi: string, index: number, disabled: boolean): HTMLTableRowElement {
    const number = document.createElement("span");
    number.className = "ln-instance-number";
    number.textContent = String(index);
    const actions = [
      { key: "insert", text: "+", title: "Insert an instance before this one", type: "multiparm/insert" as const },
      { key: "remove", text: "×", title: "Remove this instance", type: "multiparm/remove" as const },
    ];
    const buttons = actions.map(({ key, text, title, type }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ln-multi-button";
      button.textContent = text;
      button.title = title;
      button.dataset["field"] = `instance-${key}-${multi}-${index}`;
      button.disabled = disabled;
      button.addEventListener("click", () => {
        editorStore.dispatch({ type: "graph/edit", commands: [{ type, path: pathNow(path), parm: multi, index }] });
      });
      return button;
    });
    const instanceRow = row("", number, ...buttons);
    instanceRow.classList.add("ln-instance-head");
    return instanceRow;
  }

  /** A subnet's "Extract contents" (`subnet/extract`): replaces it with its children (one undo entry). */
  function extractButton(path: Path): HTMLElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ln-extract";
    button.textContent = "Extract contents";
    button.title = "Replace this subnet with the nodes inside it";
    button.dataset["field"] = "extract";
    button.addEventListener("click", () => {
      editorStore.dispatch({ type: "subnet/extract", path: pathNow(path) });
    });
    return button;
  }

  /**
   * A row: the label, cut with an ellipsis when it is longer than the label
   * column (its full text is the tooltip), then the fields.
   */
  function row(label: string, ...fields: HTMLElement[]): HTMLTableRowElement {
    const tr = document.createElement("tr");
    const labelCell = document.createElement("td");
    labelCell.className = "ln-parm-label";
    labelCell.title = label;
    const text = document.createElement("span");
    text.className = "ln-parm-label-text";
    text.textContent = label;
    labelCell.append(text);
    const fieldCell = document.createElement("td");
    fieldCell.append(...fields);
    tr.append(labelCell, fieldCell);
    return tr;
  }

  /** A parm's or input's `help` as the label's tooltip, under its name, with the label marked as having help. */
  function showHelp(tr: HTMLTableRowElement, label: string, help: string | null): void {
    const labelCell = tr.cells[0];
    if (help === null || labelCell === undefined) return;
    labelCell.title = `${label}\n${help}`;
    labelCell.classList.add("ln-has-help");
  }

  function nameField(model: ParmPanelModel): HTMLElement {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "ln-name-field";
    input.value = model.name;
    input.spellcheck = false;
    input.dataset["field"] = "name";
    input.addEventListener("change", () => apply(model.path, { kind: "rename", name: input.value }));
    return input;
  }

  function flagButtons(model: ParmPanelModel): HTMLElement[] {
    const flags: { flag: FlagName; label: string; on: boolean }[] = [
      { flag: "display", label: "Display", on: model.display },
      { flag: "bypass", label: "Bypass", on: model.bypass },
      { flag: "template", label: "Template", on: model.template },
      { flag: "lock", label: "Lock", on: model.lock },
    ];
    return flags.map(({ flag, label, on }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = on ? `ln-${flag} ln-on` : `ln-${flag}`;
      button.textContent = label;
      button.setAttribute("aria-pressed", String(on));
      button.dataset["field"] = `flag-${flag}`;
      button.addEventListener("click", () => apply(model.path, { kind: "flag", flag }));
      return button;
    });
  }

  function inputSource(input: PanelInput): HTMLElement {
    const span = document.createElement("span");
    if (input.source === null) {
      span.className = "ln-unwired";
      span.textContent = "not connected";
    } else {
      const output = input.source.output === 0 ? "" : ` (output ${input.source.output})`;
      span.textContent = `${nameOf(input.source.node)}${output}`;
    }
    return span;
  }

  /** Up/down controls of a multi-input wire; each dispatches one `wire/reorder`. */
  function reorderButtons(path: Path, input: PanelInput): HTMLElement[] {
    const moves = [
      { direction: "up" as const, symbol: "▲", title: "Move up", enabled: input.canMoveUp },
      { direction: "down" as const, symbol: "▼", title: "Move down", enabled: input.canMoveDown },
    ];
    return moves.map(({ direction, symbol, title, enabled }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ln-reorder";
      button.textContent = symbol;
      button.title = title;
      button.disabled = !enabled;
      button.dataset["field"] = `reorder-${direction}-${input.index}`;
      button.addEventListener("click", () => apply(path, { kind: "reorder", input: input.index, direction }));
      return button;
    });
  }

  /** A button parm (ADR 0026): a press is `parm/press`, which tells the host and changes no graph. */
  function buttonField(path: Path, parm: PanelParm): HTMLElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ln-parm-button";
    button.textContent = parm.label;
    if (parm.help !== null) button.title = parm.help;
    button.dataset["field"] = `parm-${parm.name}`;
    button.disabled = parm.disabled;
    button.addEventListener("click", () => {
      editorStore.dispatch({ type: "parm/press", path: pathNow(path), parm: parm.name });
    });
    return button;
  }

  function parmField(path: Path, parm: PanelParm): HTMLElement {
    const field = valueField(path, parm);
    if (parm.readOnly) return field;
    const buttons: HTMLElement[] = [];
    if (parm.hostMenu !== null && options.parmMenuItems !== undefined) buttons.push(menuButton(path, parm));
    if (parm.file && options.chooseFile !== undefined) buttons.push(fileButton(path, parm, options.chooseFile));
    if (parm.kind === "node") {
      takeNodeDrops(path, parm, field);
      buttons.push(nodePickerButton(path, parm));
    }
    if (buttons.length === 0) return field;
    const wrapper = document.createElement("span");
    wrapper.className = "ln-menu-field";
    wrapper.append(field, ...buttons);
    return wrapper;
  }

  /**
   * The browse button beside a file parm (ADR 0037): a click asks the host's
   * chooser for a file, starting from what the parm holds; the path it resolves
   * to is one `parm/edit` of that text as a literal (a backticked path stays a
   * path), so one undo entry. A cancel (null), a refusal or a node gone by then
   * changes nothing.
   */
  function fileButton(path: Path, parm: PanelParm, chooseFile: ChooseFile): HTMLElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ln-parm-menu-button";
    button.textContent = "…";
    button.title = "Choose a file";
    button.dataset["field"] = `file-${parm.name}`;
    button.addEventListener("click", () => {
      const at = pathNow(path);
      chooseFile({ path: at, parm: parm.name, current: textHeld(at, parm.name) ?? "" }).then(
        (chosen) => {
          if (chosen === null || editorStore.getGraph().nodes[pathNow(path)] === undefined) return;
          apply(path, { kind: "parm", parm: parm.name, input: parmFieldText("string", chosen) });
        },
        () => undefined,
      );
    });
    return button;
  }

  /**
   * The menu button beside a string parm with a host menu (ADR 0027): a click
   * asks the host for its choices and opens them; another click closes them.
   * A pick is one `parm/edit` of the text the pick makes from what the parm
   * holds then (an expression counts as empty text), so one undo entry.
   */
  function menuButton(path: Path, parm: PanelParm): HTMLElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ln-parm-menu-button";
    button.textContent = "▾";
    button.title = parm.hostMenu === "toggle" ? "Add or remove a choice" : "Pick a choice";
    button.setAttribute("aria-haspopup", "menu");
    button.dataset["field"] = `menu-${parm.name}`;
    button.addEventListener("click", () => {
      const wasOpen = parmMenu?.parm === parm.name;
      parmMenu?.menu.close();
      if (wasOpen || parm.hostMenu === null || options.parmMenuItems === undefined) return;
      const mode = parm.hostMenu;
      const items = options.parmMenuItems(pathNow(path), parm.name);
      const rows = parmMenuRows(mode, textHeld(pathNow(path), parm.name), items);
      const menu = openParmMenu({
        anchor: button,
        rows,
        onPick(token) {
          const input = pickParmMenuItem(mode, textHeld(pathNow(path), parm.name) ?? "", token);
          apply(path, { kind: "parm", parm: parm.name, input });
        },
        onClose() {
          if (parmMenu?.menu === menu) parmMenu = null;
          // The keyboard goes back to the menu button, the one a redraw may have made since.
          const active = document.activeElement;
          if (active !== null && active !== document.body) return;
          element.querySelector<HTMLElement>(`[data-field="menu-${parm.name}"]`)?.focus({ preventScroll: true });
        },
      });
      parmMenu = { menu, parm: parm.name };
    });
    return button;
  }

  /**
   * The picker button beside a `node` parm (ADR 0038): a click opens the graph's
   * nodes as a searchable tree (`openNodePicker`), narrowed to the template's
   * `nodeTypes`; another click closes it. A pick writes the path from the holder
   * to the node (`pickedNodePath`) as one `parm/edit`, so one undo entry.
   */
  function nodePickerButton(path: Path, parm: PanelParm): HTMLElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ln-parm-menu-button";
    button.textContent = "⌖";
    button.title = "Pick a node";
    button.setAttribute("aria-haspopup", "listbox");
    button.dataset["field"] = `pick-${parm.name}`;
    button.addEventListener("click", () => {
      const wasOpen = parmMenu?.parm === parm.name;
      parmMenu?.menu.close();
      if (wasOpen) return;
      const holder = pathNow(path);
      const held = textHeld(holder, parm.name);
      const picker = openNodePicker({
        anchor: button,
        graph: editorStore.getGraph(),
        ...(parm.nodeTypes === null ? {} : { nodeTypes: parm.nodeTypes }),
        current: held === null || held === "" ? null : resolveNodePath(holder, held),
        onPick(target) {
          writeNodePath(path, parm.name, target);
        },
        onClose() {
          if (parmMenu?.menu === picker) parmMenu = null;
          const active = document.activeElement;
          if (active !== null && active !== document.body) return;
          element.querySelector<HTMLElement>(`[data-field="pick-${parm.name}"]`)?.focus({ preventScroll: true });
        },
      });
      parmMenu = { menu: picker, parm: parm.name };
    });
    return button;
  }

  /**
   * Makes a `node` parm's field a drop target for nodes dragged from the network
   * view (ADR 0038): the view sends `ln-node-drop` with the node's path, and the
   * field writes the path to it, as a pick does.
   */
  function takeNodeDrops(path: Path, parm: PanelParm, field: HTMLElement): void {
    field.dataset[NODE_DROP_DATA] = parm.name;
    field.addEventListener(NODE_DROP_EVENT, (event) => {
      if (event instanceof CustomEvent && typeof event.detail?.path === "string") writeNodePath(path, parm.name, event.detail.path);
    });
  }

  /** Sets the `node` parm `parm` of the node shown as `builtFor` to the path from it to `target`, one `parm/edit`. */
  function writeNodePath(builtFor: Path, parm: string, target: Path): void {
    const holder = pathNow(builtFor);
    if (editorStore.getGraph().nodes[holder] === undefined) return;
    apply(builtFor, { kind: "parm", parm, input: parmFieldText("node", pickedNodePath(holder, target)) });
  }

  /** The text a string parm holds now; null for an expression or a missing node. */
  function textHeld(path: Path, parm: string): string | null {
    const value = editorStore.getGraph().nodes[path]?.parms[parm];
    return typeof value === "string" ? value : null;
  }

  /**
   * A right click on a parm's row (#251): its context menu at the pointer
   * (`parmContextMenu`): copy the parm, paste a reference to the copied one or
   * its value, type an expression, delete one, revert to the default.
   */
  /** A parm's context menu; a disabled parm (ADR 0041) can only be copied. */
  function openParmActions(event: MouseEvent, builtFor: Path, parm: string, disabled: boolean): void {
    event.preventDefault();
    contextMenu?.close();
    const path = pathNow(builtFor);
    const all = parmContextMenu(editorStore.getGraph(), types, path, parm, editorStore.getCopiedParm());
    const rows = disabled ? all.map((menuRow) => (menuRow.action === "copy" ? menuRow : { ...menuRow, enabled: false })) : all;
    if (rows.length === 0) return;
    const menu = openParmContextMenu({
      document,
      at: { x: event.clientX, y: event.clientY },
      rows,
      onPick: (action) => runParmAction(builtFor, parm, action),
      onClose() {
        if (contextMenu === menu) contextMenu = null;
      },
    });
    contextMenu = menu;
  }

  /**
   * What a context menu row does. Copy remembers the parm in the editor store
   * and puts its absolute reference on the system clipboard as text; a paste,
   * Delete Expression and Revert are one `parm/set` each (`graph/edit`, one
   * history entry); Edit Expression opens the expression field.
   */
  function runParmAction(builtFor: Path, parm: string, action: ParmMenuAction): void {
    const path = pathNow(builtFor);
    const graph = editorStore.getGraph();
    switch (action) {
      case "copy": {
        const target = { node: path, parm };
        editorStore.copyParm(target);
        writeClipboardText(`(ch ${referenceTargetPath(target)})`);
        return;
      }
      case "paste-relative":
      case "paste-absolute":
      case "paste-value": {
        const copied = editorStore.getCopiedParm();
        if (copied === null) return;
        const kind = action === "paste-relative" ? "relative-reference" : action === "paste-absolute" ? "absolute-reference" : "value";
        const value = pastedParmValue(graph, types, copied, path, parm, kind);
        if (value !== null) setParm(path, parm, value);
        return;
      }
      case "edit-expression":
        openExpressionEditor(parm);
        return;
      case "delete-expression": {
        const template = valueTemplateOf(graph, types, path, parm);
        if (template !== null) setParm(path, parm, valueWithoutExpression(template, options.evaluateParm?.(path, parm)));
        return;
      }
      case "revert": {
        const template = valueTemplateOf(graph, types, path, parm);
        if (template !== null) setParm(path, parm, template.default);
        return;
      }
    }
  }

  function setParm(path: Path, parm: string, value: ParmValue): void {
    const commands = parmSetCommands(editorStore.getGraph(), types, path, parm, value);
    if (commands !== null) editorStore.dispatch({ type: "graph/edit", commands });
  }

  /** The system clipboard gets `text` when the page may write it; a refusal is ignored (the copied parm is kept anyway). */
  function writeClipboardText(text: string): void {
    try {
      ownerWindow?.navigator.clipboard?.writeText(text).catch(() => undefined);
    } catch {
      // No clipboard here (an insecure page): the copied parm still works for pasting.
    }
  }

  /** Draws the toggle or menu parm `parm` as a text field to type an expression into, focused. */
  function openExpressionEditor(parm: string): void {
    expressionEditor = parm;
    render();
    const field = element.querySelector<HTMLInputElement>(`input[data-field="parm-${parm}"]`);
    field?.focus({ preventScroll: true });
    field?.select();
  }

  /** The expression field stops being typed into: the parm is drawn as it holds again. */
  function closeExpressionEditor(): void {
    if (expressionEditor === null) return;
    expressionEditor = null;
    scheduleRender();
  }

  function valueField(path: Path, parm: PanelParm): HTMLElement {
    if (parm.expression !== null || expressionEditor === parm.name) return expressionField(path, parm);
    if (parm.multiline) return multilineField(path, parm);
    const field = parmControl(parm);
    const fieldElement = editableField(path, parm, field);
    if (parm.slider === null || !(field instanceof HTMLInputElement)) return fieldElement;
    const slider = sliderControl(path, parm, parm.slider, field);
    for (const control of [field, slider]) {
      control.addEventListener("pointerdown", (event) => onLadderPress(event, path, parm, [field, slider]));
      // Keeps the browser's middle-button autoscroll and paste away from the ladder.
      control.addEventListener("mousedown", preventMiddle);
      control.addEventListener("auxclick", preventMiddle);
    }
    const wrapper = document.createElement("span");
    wrapper.className = "ln-slider-field";
    wrapper.append(fieldElement, slider);
    return wrapper;
  }

  /** A middle-button press on a float or int field or its slider opens the ladder at the pointer. */
  function onLadderPress(event: PointerEvent, path: Path, parm: PanelParm, controls: readonly HTMLInputElement[]): void {
    if (event.button !== 1) return;
    event.preventDefault();
    if (local !== null || parm.readOnly) return;
    if ((parm.kind !== "float" && parm.kind !== "int") || typeof parm.value !== "number") return;
    const ladder = openLadder(parm.kind, parm.value, { x: event.clientX, y: event.clientY });
    const opened: LocalDrag = { kind: "ladder", ladder, overlay: showLadder(document, ladder), controls };
    for (const control of controls) control.classList.add("ln-ladder-active");
    if (!startDrag(opened, path, parm.name)) return;
    document.addEventListener("pointermove", onLadderMove);
    document.addEventListener("pointerup", onLadderUp);
  }

  function onLadderMove(event: PointerEvent): void {
    if (local === null || local.kind !== "ladder") return;
    const ladder = local;
    const next = moveLadder(ladder.ladder, { x: event.clientX, y: event.clientY });
    const changed = next.value !== ladder.ladder.value;
    ladder.ladder = next;
    ladder.overlay.update(next);
    if (!changed) return;
    for (const control of ladder.controls) control.value = String(next.value);
    editorStore.dispatch({ type: "parm/drag-step", input: String(next.value) });
  }

  function onLadderUp(event: PointerEvent): void {
    if (event.button === 1) endDrag();
  }

  /**
   * Makes `drag` the panel's own and starts the editor store's parm gesture;
   * false (the drag dropped, the panel redrawn) when the store refused it.
   * While it runs, Esc, a pointer cancel and the window losing focus cancel it.
   */
  function startDrag(drag: LocalDrag, path: Path, parm: string | readonly string[]): boolean {
    local = drag;
    editorStore.dispatch(
      typeof parm === "string" ? { type: "parm/drag-start", path: pathNow(path), parm } : { type: "parm/drag-start", path: pathNow(path), parms: parm },
    );
    if (!parmGestureRuns()) {
      settle();
      return false;
    }
    ownerWindow?.addEventListener("keydown", onDragKey, true);
    ownerWindow?.addEventListener("blur", cancelDrag);
    document.addEventListener("pointercancel", cancelDrag);
    return true;
  }

  function parmGestureRuns(): boolean {
    return editorStore.getGesture()?.drag.kind === "parm";
  }

  /** The release: completes the parm gesture as one history entry. */
  function endDrag(): void {
    if (local === null) return;
    editorStore.dispatch({ type: "parm/drag-end" });
    settle();
  }

  /** Esc, a pointer cancel or the window losing focus: the value from before the drag comes back, no entry. */
  function cancelDrag(): void {
    if (local === null) return;
    editorStore.dispatch({ type: "gesture/cancel" });
    settle();
  }

  /** Esc cancels the drag before the network view's keymap sees it. */
  function onDragKey(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelDrag();
  }

  /**
   * Once the editor store's parm gesture is over (completed, cancelled, or
   * completed by a foreign change), drops the panel's own drag and redraws.
   */
  function settle(): void {
    if (local === null || parmGestureRuns()) return;
    const ended = local;
    local = null;
    ownerWindow?.removeEventListener("keydown", onDragKey, true);
    ownerWindow?.removeEventListener("blur", cancelDrag);
    document.removeEventListener("pointercancel", cancelDrag);
    document.removeEventListener("pointermove", onLadderMove);
    document.removeEventListener("pointerup", onLadderUp);
    document.removeEventListener("pointermove", onRampMove);
    document.removeEventListener("pointerup", onRampUp);
    if (ended.kind === "ladder") ended.overlay.remove();
    render();
  }

  /**
   * A multi-line string parm (a code snippet): Enter is a line break and Tab
   * indents (Shift+Tab still leaves the field). The text is committed when the
   * field loses focus (`change`) or on Ctrl/Cmd+Enter, which keeps the focus:
   * one `parm/edit` per edit, so one undo entry.
   */
  function multilineField(path: Path, parm: PanelParm): HTMLElement {
    const area = document.createElement("textarea");
    area.className = "ln-multiline-field";
    area.rows = MULTILINE_ROWS;
    area.wrap = "off";
    area.spellcheck = false;
    area.value = String(parm.value);
    area.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        apply(path, { kind: "parm", parm: parm.name, input: area.value });
        return;
      }
      if (event.key === "Tab" && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        area.setRangeText(INDENT, area.selectionStart, area.selectionEnd, "end");
      }
    });
    return editableField(path, parm, area);
  }

  /**
   * Makes `field` the parm's field: it commits on `change` (one `parm/edit`),
   * shows the parm's problems (a broken reference, a cycle) as its tooltip and
   * colour, and in a one-line text field Escape puts back what the parm holds.
   * On a toggle's box or a menu Alt+E opens the expression field.
   */
  function editableField(path: Path, parm: PanelParm, field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): HTMLElement {
    field.dataset["field"] = `parm-${parm.name}`;
    if (parm.problems.length > 0) {
      field.classList.add(parm.severity === "warning" ? "ln-field-warning" : "ln-field-error");
      field.title = parm.problems.map(describeProblem).join("\n");
    }
    if (parm.readOnly) {
      // Fixed at creation (`parm/set` refuses it), or its Disable When holds (ADR 0041): shown but cannot change.
      field.disabled = true;
      if (!parm.disabled) field.title = "Set when the node was created";
      return field;
    }
    field.addEventListener("change", () => {
      const input = field instanceof HTMLInputElement && field.type === "checkbox" ? field.checked : field.value;
      apply(path, { kind: "parm", parm: parm.name, input });
    });
    field.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.altKey && event.code === "KeyE" && (field instanceof HTMLSelectElement || (field instanceof HTMLInputElement && field.type === "checkbox"))) {
        event.preventDefault();
        openExpressionEditor(parm.name);
        return;
      }
      if (event.key !== "Escape" || !(field instanceof HTMLInputElement) || field.type !== "text") return;
      event.preventDefault();
      event.stopPropagation();
      if (expressionEditor === parm.name && parm.expression === null) {
        closeExpressionEditor();
        return;
      }
      field.value = fieldText(parm);
    });
    return field;
  }

  /** What a parm's text field shows for the value it holds (`parmFieldText`). */
  function fieldText(parm: PanelParm): string {
    return parm.value === null || parm.kind === "button" ? "" : parmFieldText(parm.kind, parm.value);
  }

  /**
   * The slider beside a number field. The first `input` event starts a drag
   * (`parm/drag-start`); each one is a step and shows the value in the field;
   * `change` or pointer up anywhere ends it; losing focus to another element
   * ends it, losing it with the window cancels it.
   */
  function sliderControl(path: Path, parm: PanelParm, slider: PanelSlider, field: HTMLInputElement): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "range";
    input.className = "ln-slider";
    input.min = String(slider.min);
    input.max = String(slider.max);
    input.step = String(slider.step);
    input.value = String(parm.value);
    input.dataset["field"] = `slider-${parm.name}`;
    input.addEventListener("input", () => {
      if (local === null && !startDrag({ kind: "slider" }, path, parm.name)) return;
      if (local?.kind !== "slider") return;
      field.value = input.value;
      editorStore.dispatch({ type: "parm/drag-step", input: input.value });
    });
    input.addEventListener("change", endSlider);
    input.addEventListener("blur", () => {
      if (document.hasFocus()) endSlider();
    });
    return input;
  }

  function endSlider(): void {
    if (local?.kind === "slider") endDrag();
  }

  /**
   * A parm holding an expression (ADR 0023), or a toggle or menu whose
   * expression is being typed (#251): an `expr` mark and a text field with the
   * expression's text (in backticks for a string parm), edited like any field:
   * text that is a value of the parm's kind replaces the expression with that
   * value, other text is the new expression (`parseParmInput`). A toggle or
   * menu being typed into goes back to its box or list when the field is left.
   */
  function expressionField(path: Path, parm: PanelParm): HTMLElement {
    const mark = document.createElement("span");
    mark.className = "ln-expression-mark";
    mark.textContent = "expr";
    const wrapper = document.createElement("span");
    wrapper.className = "ln-expression-field";
    wrapper.append(mark);
    const input = document.createElement("input");
    input.type = "text";
    input.spellcheck = false;
    input.className = "ln-expression";
    input.value = fieldText(parm);
    input.title =
      parm.kind === "string" || parm.kind === "node"
        ? "An expression: the text between the backticks. Text without them is a plain string."
        : "An expression. A value typed here replaces it.";
    if (parm.expression === null) {
      // Typed into from a toggle or menu: leaving it without a change shows the box or list again.
      input.addEventListener("blur", () => {
        if (expressionEditor === parm.name) closeExpressionEditor();
      });
      input.addEventListener("change", () => {
        if (expressionEditor === parm.name) expressionEditor = null;
      });
    }
    wrapper.append(editableField(path, parm, input));
    return wrapper;
  }

  function parmControl(parm: PanelParm): HTMLInputElement | HTMLSelectElement {
    if (parm.kind === "menu") {
      const select = document.createElement("select");
      for (const option of parm.menu) {
        const item = document.createElement("option");
        item.value = option.token;
        item.textContent = option.valid ? option.label : `${option.label} (not a menu item)`;
        item.disabled = !option.valid;
        select.append(item);
      }
      select.value = String(parm.value);
      return select;
    }
    const input = document.createElement("input");
    if (parm.kind === "toggle") {
      input.type = "checkbox";
      input.checked = parm.value === true;
    } else if (parm.kind === "string" || parm.kind === "node") {
      // A node parm is its path as text (ADR 0030); a node picker comes later.
      input.type = "text";
      input.spellcheck = false;
      input.value = String(parm.value);
    } else {
      // Text, not `type="number"`: anything that is not a number is an expression (#251).
      input.type = "text";
      input.spellcheck = false;
      input.className = "ln-number";
      input.value = String(parm.value);
    }
    return input;
  }

  // During its own drag the panel already shows the value; it redraws when the
  // parm gesture is over, whoever ended it.
  let shownGraph = editorStore.getGraph();
  const unsubscribe = editorStore.subscribe((notification) => {
    const graphChanged = notification.graph !== shownGraph;
    shownGraph = notification.graph;
    for (const event of notification.events) {
      if (event.type !== "node:renamed") continue;
      const renamed = event.renames.find((rename) => rename.from === shownPath);
      if (renamed !== undefined) shownPath = renamed.to;
    }
    if (local !== null) {
      settle();
      return;
    }
    if (graphChanged || notification.events.some((event) => event.type === "selection:changed" || event.type === "problems:changed")) scheduleRender();
  });
  // A drag released back on its start value fires no `change`.
  document.addEventListener("pointerup", endSlider);
  element.addEventListener("pointerdown", onPanelPress, true);
  document.addEventListener("pointerup", onPanelRelease, true);
  document.addEventListener("pointercancel", onPanelRelease, true);
  ownerWindow?.addEventListener("blur", onPanelRelease);
  element.addEventListener("change", onMenuDone);
  element.addEventListener("focusout", onMenuDone);
  for (const type of MENU_PASSED_EVENTS) document.addEventListener(type, onInputPastMenu, true);
  render();

  return {
    destroy() {
      endDrag();
      parmMenu?.menu.close();
      contextMenu?.close();
      document.removeEventListener("pointerup", endSlider);
      element.removeEventListener("pointerdown", onPanelPress, true);
      document.removeEventListener("pointerup", onPanelRelease, true);
      document.removeEventListener("pointercancel", onPanelRelease, true);
      ownerWindow?.removeEventListener("blur", onPanelRelease);
      element.removeEventListener("change", onMenuDone);
      element.removeEventListener("focusout", onMenuDone);
      for (const type of MENU_PASSED_EVENTS) document.removeEventListener(type, onInputPastMenu, true);
      if (renderTimer !== null) clearTimeout(renderTimer);
      unsubscribe();
      element.replaceChildren();
      element.classList.remove("ln-parm-panel");
    },
  };
}

function preventMiddle(event: MouseEvent): void {
  if (event.button === 1) event.preventDefault();
}
