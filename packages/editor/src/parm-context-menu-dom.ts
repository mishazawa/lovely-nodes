import type { ParmContextRow, ParmMenuAction } from "./parm-context-menu.js";
import { stepHighlight } from "./tab-search.js";

export type ParmContextMenuOptions = {
  /** The document the menu goes into (on its `body`). */
  readonly document: Document;
  /** Where it opens: the pointer, in the window's pixels. */
  readonly at: { readonly x: number; readonly y: number };
  /** What to show, from `parmContextMenu`. */
  readonly rows: readonly ParmContextRow[];
  /** Called with the picked row's action; the menu has closed by then. Never called for a greyed row. */
  readonly onPick: (action: ParmMenuAction) => void;
  /** Called once when the menu closes, picked or not. */
  readonly onClose: () => void;
};

export type ParmContextMenu = { readonly close: () => void };

/**
 * Opens a parm's context menu (#251) as a fixed-position list on
 * `document.body` at the pointer, so the panel's redraws leave it in place:
 * one row per action, greyed when unavailable. A click or Enter picks, the
 * arrows move the highlight over available rows, Escape, Tab, a press
 * elsewhere or the window losing focus closes. Keys pressed in it stay out of
 * the network view's keymap. The look is the host menu's (`.ln-parm-menu`, in
 * the Parameter panel's stylesheet).
 */
export function openParmContextMenu(options: ParmContextMenuOptions): ParmContextMenu {
  const { document, rows } = options;
  const ownerWindow = document.defaultView;

  const menu = document.createElement("div");
  menu.className = "ln-parm-menu ln-parm-context-menu";
  menu.tabIndex = -1;
  menu.setAttribute("role", "menu");

  const elements: HTMLElement[] = [];
  rows.forEach((row, index) => {
    const item = document.createElement("div");
    item.className = row.enabled ? "ln-parm-menu-item" : "ln-parm-menu-item ln-disabled";
    item.setAttribute("role", "menuitem");
    if (!row.enabled) item.setAttribute("aria-disabled", "true");
    item.dataset["action"] = row.action;
    item.textContent = row.label;
    item.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (row.enabled) pick(row.action);
    });
    item.addEventListener("pointermove", () => {
      if (row.enabled && highlight !== index) setHighlight(index);
    });
    elements.push(item);
    menu.append(item);
  });

  document.body.append(menu);
  place(menu, options.at, ownerWindow);

  let highlight = -1;
  let open = true;

  function setHighlight(index: number): void {
    elements[highlight]?.classList.remove("ln-highlight");
    highlight = index;
    elements[highlight]?.classList.add("ln-highlight");
  }

  /** The next enabled row from `from` in direction `step`, or -1 when there is none. */
  function nextEnabled(from: number, step: 1 | -1): number {
    let index = from;
    for (let tries = 0; tries < rows.length; tries++) {
      index = index === -1 ? (step === 1 ? 0 : rows.length - 1) : stepHighlight(index, step, rows.length);
      if (rows[index]?.enabled === true) return index;
    }
    return -1;
  }

  function close(): void {
    if (!open) return;
    open = false;
    document.removeEventListener("pointerdown", onOutsidePointer, true);
    ownerWindow?.removeEventListener("blur", close);
    menu.remove();
    options.onClose();
  }

  function pick(action: ParmMenuAction): void {
    close();
    options.onPick(action);
  }

  function onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = nextEnabled(highlight, event.key === "ArrowDown" ? 1 : -1);
      if (next !== -1) setHighlight(next);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[highlight];
      if (row?.enabled === true) pick(row.action);
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    }
  }

  function onOutsidePointer(event: PointerEvent): void {
    if (event.target instanceof Node && menu.contains(event.target)) return;
    close();
  }

  menu.addEventListener("keydown", onKeyDown);
  menu.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("pointerdown", onOutsidePointer, true);
  ownerWindow?.addEventListener("blur", close);
  menu.focus({ preventScroll: true });
  return { close };
}

/** At the point, moved left or up when the window has no room for it there. */
function place(menu: HTMLElement, at: { readonly x: number; readonly y: number }, ownerWindow: Window | null): void {
  const viewWidth = ownerWindow?.innerWidth ?? Infinity;
  const viewHeight = ownerWindow?.innerHeight ?? Infinity;
  const left = at.x + menu.offsetWidth > viewWidth ? Math.max(0, viewWidth - menu.offsetWidth) : at.x;
  const top = at.y + menu.offsetHeight > viewHeight ? Math.max(0, at.y - menu.offsetHeight) : at.y;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}
