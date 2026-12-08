import type { Graph, Path } from "@lovely-nodes/core";
import { nodePickerRows, type NodePickerRow } from "./node-picker.js";

export type NodePickerOptions = {
  /** The picker button: the picker opens below it (above when there is no room). */
  readonly anchor: HTMLElement;
  readonly graph: Graph;
  /** The template's `nodeTypes` filter; every type without one. */
  readonly nodeTypes?: readonly string[];
  /** The absolute path the parm names now, highlighted; null for none. */
  readonly current: Path | null;
  /** Called with the picked node's absolute path; the picker has closed by then. */
  readonly onPick: (path: Path) => void;
  /** Called once when the picker closes, picked or not. */
  readonly onClose: () => void;
};

export type NodePicker = { readonly close: () => void };

/**
 * Opens the node picker of a `node` parm (ADR 0038) as a fixed-position box on
 * `document.body`, so the panel's redraws leave it in place: a search field,
 * focused, over the graph's nodes as an indented tree (`nodePickerRows`), the
 * rows a node cannot be picked from greyed. Typing narrows the tree; the arrows
 * move over the pickable rows, Enter or a click picks, Escape, Tab, a press
 * elsewhere or the window losing focus closes (the anchor's own click is left to
 * the caller). Keys pressed in it stay out of the network view's keymap. Only the
 * DOM; the look is in the Parameter panel's stylesheet (`.ln-node-picker`).
 */
export function openNodePicker(options: NodePickerOptions): NodePicker {
  const { anchor } = options;
  const document = anchor.ownerDocument;
  const ownerWindow = document.defaultView;

  const box = document.createElement("div");
  box.className = "ln-parm-menu ln-node-picker";
  const search = document.createElement("input");
  search.type = "text";
  search.spellcheck = false;
  search.placeholder = "Search nodes";
  search.className = "ln-node-picker-search";
  const list = document.createElement("div");
  list.setAttribute("role", "listbox");
  box.append(search, list);

  let rows: NodePickerRow[] = [];
  let elements: HTMLElement[] = [];
  let highlight = -1;
  let open = true;

  function fill(): void {
    rows = nodePickerRows(options.graph, { nodeTypes: options.nodeTypes, query: search.value, current: options.current });
    elements = [];
    highlight = -1;
    list.replaceChildren();
    rows.forEach((row, index) => {
      const item = document.createElement("div");
      item.className = row.pickable ? "ln-parm-menu-item" : "ln-parm-menu-item ln-disabled";
      if (row.current) item.classList.add("ln-current");
      item.setAttribute("role", "option");
      item.dataset["path"] = row.path;
      item.style.paddingLeft = `${8 + row.depth * 14}px`;
      item.textContent = row.name;
      item.title = row.path;
      if (row.pickable) {
        item.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          event.stopPropagation();
          pick(row.path);
        });
        item.addEventListener("pointermove", () => {
          if (highlight !== index) setHighlight(index);
        });
      }
      elements.push(item);
      list.append(item);
    });
    if (rows.length === 0) {
      const empty = document.createElement("div");
      empty.className = "ln-parm-menu-item ln-disabled";
      empty.textContent = "No match";
      list.append(empty);
    }
    const current = rows.findIndex((row) => row.current && row.pickable);
    setHighlight(current !== -1 ? current : rows.findIndex((row) => row.pickable));
  }

  function setHighlight(index: number): void {
    elements[highlight]?.classList.remove("ln-highlight");
    highlight = index;
    const element = elements[highlight];
    element?.classList.add("ln-highlight");
    element?.scrollIntoView({ block: "nearest" });
  }

  /** The next pickable row from the highlight in `step`'s direction, wrapping; the highlight when there is none. */
  function stepped(step: 1 | -1): number {
    for (let offset = 1; offset <= rows.length; offset++) {
      const index = (((highlight + step * offset) % rows.length) + rows.length) % rows.length;
      if (rows[index]?.pickable === true) return index;
    }
    return highlight;
  }

  function close(): void {
    if (!open) return;
    open = false;
    document.removeEventListener("pointerdown", onOutsidePointer, true);
    ownerWindow?.removeEventListener("blur", close);
    box.remove();
    options.onClose();
  }

  function pick(path: Path): void {
    close();
    options.onPick(path);
  }

  function onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight(stepped(event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[highlight];
      if (row?.pickable === true) pick(row.path);
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    }
  }

  function onOutsidePointer(event: PointerEvent): void {
    const target = event.target;
    if (target instanceof Node && (box.contains(target) || anchor.contains(target))) return;
    const field = anchor.dataset["field"];
    if (field !== undefined && target instanceof Element && target.closest(`[data-field="${field}"]`) !== null) return;
    close();
  }

  search.addEventListener("input", fill);
  box.addEventListener("keydown", onKeyDown);
  box.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("pointerdown", onOutsidePointer, true);
  ownerWindow?.addEventListener("blur", close);
  document.body.append(box);
  fill();
  place(box, anchor.getBoundingClientRect(), ownerWindow);
  search.focus({ preventScroll: true });
  return { close };
}

/** Below the anchor, its right edges lined up; above it when the window has no room below. */
function place(box: HTMLElement, anchor: DOMRect, ownerWindow: Window | null): void {
  const height = box.offsetHeight;
  const width = box.offsetWidth;
  const viewHeight = ownerWindow?.innerHeight ?? Infinity;
  const below = anchor.bottom + 2;
  const top = below + height > viewHeight && anchor.top - 2 - height >= 0 ? anchor.top - 2 - height : below;
  box.style.top = `${top}px`;
  box.style.left = `${Math.max(0, anchor.right - width)}px`;
}
