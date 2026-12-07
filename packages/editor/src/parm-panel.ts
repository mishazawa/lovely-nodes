import { nameOf, validate, type FlagName, type Path } from "@lovely-nodes/core";
import { describeProblem } from "./describe-problem.js";
import type { EditorStore } from "./editor-store.js";
import type { Intent } from "./intents.js";
import type { PanelEdit } from "./parm-edit.js";
import {
  parmPanelModel,
  type PanelInput,
  type PanelParm,
  type PanelSlider,
  type ParmPanelModel,
} from "./parm-panel-model.js";
import { startParmLadderDrag, type ParmLadderDrag } from "./parm-ladder-drag.js";
import { showLadder, type LadderOverlay } from "./parm-ladder-dom.js";
import { installParmPanelStyles } from "./parm-panel-styles.js";
import { DEFAULT_PARM_UPDATE, startParmSliderDrag, type ParmSliderDrag, type ParmUpdate } from "./parm-slider.js";

export type ParmPanelOptions = {
  /** The element the panel fills; it gets the `ln-parm-panel` class. */
  readonly element: HTMLElement;
  /**
   * The editor store whose current node the panel shows; the panel redraws on
   * its notifications and sends each edit to it as an intent. The graph and
   * the node types come from it too.
   */
  readonly editorStore: EditorStore;
  /** Whether a slider or ladder drag dispatches every step (`"live"`, the default) or only on release. */
  readonly parmUpdate?: ParmUpdate;
};

export type ParmPanel = {
  /** Changes when slider and ladder drags dispatch; takes effect from the next drag. */
  readonly setParmUpdate: (mode: ParmUpdate) => void;
  readonly getParmUpdate: () => ParmUpdate;
  /** Removes listeners and the panel's content. */
  readonly destroy: () => void;
};

/**
 * The Parameter panel for the current node (with a note when more are selected): name, flags, input sources, one
 * field per parm template and the node's problems. Redrawn from
 * `parmPanelModel` after every editor store notification that changes the graph or the selection; each edit is
 * an intent (`parm/edit`, `node/rename`, `flag/set`, `wire/reorder`, `subnet/extract`) dispatched to the editor store.
 * Int and float parms get a slider beside the field; a drag is one keyed
 * entry of the editor store's transitional history (`startParmSliderDrag`), and the panel is not redrawn until it
 * ends, so the slider under the pointer stays in place.
 * A middle-button press on such a field or its slider opens a ladder
 * (`startParmLadderDrag`): one keyed entry too, committed when the button
 * comes up, cancelled by Esc.
 */
export function mountParmPanel(options: ParmPanelOptions): ParmPanel {
  const { element, editorStore } = options;
  const { store, types } = editorStore;
  /** Transitional: what the slider and the ladder record through until they become intents. */
  const history = editorStore.history;
  const document = element.ownerDocument;
  installParmPanelStyles(document);
  element.classList.add("ln-parm-panel");
  let parmUpdate: ParmUpdate = options.parmUpdate ?? DEFAULT_PARM_UPDATE;
  /** The slider drag in progress, if any. */
  let drag: ParmSliderDrag | null = null;
  /** The ladder drag in progress, if any, with its overlay and the controls that show its value. */
  let ladder: {
    readonly drag: ParmLadderDrag;
    readonly overlay: LadderOverlay;
    readonly controls: readonly HTMLInputElement[];
  } | null = null;

  function render(): void {
    const focused = focusedField();
    const graph = store.getGraph();
    const selected = editorStore.getState().selection;
    const model = parmPanelModel(graph, types, selected.current, validate(graph, types));
    const content = model === null ? emptyContent() : nodeContent(model);
    const more = selected.nodes.length - 1;
    if (model !== null && more > 0) content.splice(2, 0, moreSelectedNote(more));
    element.replaceChildren(...content);
    if (focused !== null) element.querySelector<HTMLElement>(`[data-field="${focused}"]`)?.focus({ preventScroll: true });
  }

  /** Keeps keyboard focus on the same field across a redraw. */
  function focusedField(): string | null {
    const active = document.activeElement;
    if (active === null || !element.contains(active) || !(active instanceof HTMLElement)) return null;
    return active.dataset["field"] ?? null;
  }

  function apply(path: Path, edit: PanelEdit): void {
    const before = store.getGraph();
    editorStore.dispatch(intentOf(path, edit));
    // Nothing changed (the same value, text that is not a value, a refusal): show the stored value again.
    if (store.getGraph() === before) render();
  }

  function intentOf(path: Path, edit: PanelEdit): Intent {
    switch (edit.kind) {
      case "parm":
        return { type: "parm/edit", path, parm: edit.parm, input: edit.input };
      case "rename":
        return { type: "node/rename", path, name: edit.name };
      case "flag": {
        // Display moves by setting it elsewhere; clicking it on its holder does nothing.
        const on = store.getGraph().nodes[path]?.flags[edit.flag] === true;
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
      if (index === 0) inputRow.classList.add("ln-section");
      table.append(inputRow);
    });
    model.parms.forEach((parm, index) => {
      const parmRow = row(parm.label, parmField(model.path, parm));
      if (parm.help !== null) {
        const labelCell = parmRow.cells[0];
        if (labelCell !== undefined) {
          labelCell.title = parm.help;
          labelCell.classList.add("ln-has-help");
        }
      }
      if (index === 0) parmRow.classList.add("ln-section");
      table.append(parmRow);
    });

    const content: HTMLElement[] = [...header, table];
    if (model.extractable) content.push(extractButton(model.path));
    if (model.problems.length > 0) {
      const problems = document.createElement("div");
      problems.className = "ln-panel-problems";
      for (const problem of model.problems) {
        const line = document.createElement("div");
        line.className = "ln-panel-problem";
        line.textContent = `● ${describeProblem(problem)}`;
        problems.append(line);
      }
      content.push(problems);
    }
    return content;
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
      editorStore.dispatch({ type: "subnet/extract", path });
    });
    return button;
  }

  function row(label: string, ...fields: HTMLElement[]): HTMLTableRowElement {
    const tr = document.createElement("tr");
    const labelCell = document.createElement("td");
    labelCell.className = "ln-parm-label";
    labelCell.textContent = label;
    const fieldCell = document.createElement("td");
    fieldCell.append(...fields);
    tr.append(labelCell, fieldCell);
    return tr;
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

  function parmField(path: Path, parm: PanelParm): HTMLElement {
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
    if (drag !== null || ladder !== null || parm.readOnly) return;
    if ((parm.kind !== "float" && parm.kind !== "int") || typeof parm.value !== "number") return;
    const ladderDrag = startParmLadderDrag({
      store,
      history,
      types,
      path,
      parm: parm.name,
      mode: parmUpdate,
      kind: parm.kind,
      value: parm.value,
      point: { x: event.clientX, y: event.clientY },
    });
    ladder = { drag: ladderDrag, overlay: showLadder(document, ladderDrag.getLadder()), controls };
    for (const control of controls) control.classList.add("ln-ladder-active");
    document.addEventListener("pointermove", onLadderMove);
    document.addEventListener("pointerup", onLadderUp);
    document.addEventListener("pointercancel", cancelLadder);
    window.addEventListener("keydown", onLadderKey, true);
    window.addEventListener("blur", cancelLadder);
  }

  function onLadderMove(event: PointerEvent): void {
    if (ladder === null) return;
    const next = ladder.drag.move({ x: event.clientX, y: event.clientY });
    ladder.overlay.update(next);
    for (const control of ladder.controls) control.value = String(next.value);
  }

  function onLadderUp(event: PointerEvent): void {
    if (event.button === 1) endLadder("release");
  }

  /** Esc closes the ladder before the network view's keymap sees it. */
  function onLadderKey(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelLadder();
  }

  function cancelLadder(): void {
    endLadder("cancel");
  }

  /** Closes the ladder: `release` commits its value, `cancel` puts back the one from before the press. */
  function endLadder(how: "release" | "cancel"): void {
    if (ladder === null) return;
    const ended = ladder;
    ladder = null;
    document.removeEventListener("pointermove", onLadderMove);
    document.removeEventListener("pointerup", onLadderUp);
    document.removeEventListener("pointercancel", cancelLadder);
    window.removeEventListener("keydown", onLadderKey, true);
    window.removeEventListener("blur", cancelLadder);
    ended.overlay.remove();
    if (how === "release") ended.drag.release();
    else ended.drag.cancel();
    render();
  }

  function editableField(path: Path, parm: PanelParm, field: HTMLInputElement | HTMLSelectElement): HTMLElement {
    field.dataset["field"] = `parm-${parm.name}`;
    if (parm.readOnly) {
      // Fixed at creation: `parm/set` refuses it, so it is shown but cannot change.
      field.disabled = true;
      field.title = "Set when the node was created";
      return field;
    }
    field.addEventListener("change", () => {
      const input = field instanceof HTMLInputElement && field.type === "checkbox" ? field.checked : field.value;
      apply(path, { kind: "parm", parm: parm.name, input });
    });
    return field;
  }

  /**
   * The slider beside a number field. The first `input` event starts a drag;
   * each one is a step and shows the value in the field; `change`, pointer up
   * anywhere or losing focus ends it and redraws the panel.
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
      if (drag === null) drag = startParmSliderDrag({ store, history, types, path, parm: parm.name, mode: parmUpdate });
      field.value = input.value;
      drag.step(input.value);
    });
    for (const type of ["change", "blur"] as const) input.addEventListener(type, endDrag);
    return input;
  }

  function endDrag(): void {
    if (drag === null) return;
    const ended = drag;
    drag = null;
    ended.release();
    render();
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
    } else if (parm.kind === "string") {
      input.type = "text";
      input.spellcheck = false;
      input.value = String(parm.value);
    } else {
      input.type = "number";
      input.step = parm.kind === "int" ? "1" : "any";
      input.value = String(parm.value);
    }
    return input;
  }

  // During a drag the slider's own field already shows the value; redraw when it ends.
  // A selection change ends a drag; a graph change alone waits for the drag to end.
  let shownGraph = store.getGraph();
  const unsubscribe = editorStore.subscribe((notification) => {
    const graphChanged = notification.graph !== shownGraph;
    shownGraph = notification.graph;
    if (notification.events.some((event) => event.type === "selection:changed")) endDragOrRender();
    else if (graphChanged && drag === null && ladder === null) render();
  });
  // A drag released back on its start value fires no `change`.
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);
  render();

  function endDragOrRender(): void {
    if (ladder !== null) endLadder("release");
    else if (drag === null) render();
    else endDrag();
  }

  return {
    setParmUpdate(mode) {
      parmUpdate = mode;
    },
    getParmUpdate: () => parmUpdate,
    destroy() {
      if (drag !== null) {
        drag.release();
        drag = null;
      }
      endLadder("release");
      document.removeEventListener("pointerup", endDrag);
      document.removeEventListener("pointercancel", endDrag);
      unsubscribe();
      element.replaceChildren();
      element.classList.remove("ln-parm-panel");
    },
  };
}

function preventMiddle(event: MouseEvent): void {
  if (event.button === 1) event.preventDefault();
}
