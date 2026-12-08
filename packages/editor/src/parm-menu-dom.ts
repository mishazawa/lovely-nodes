import type { ParmMenuRow } from "./parm-menu.js";
import { stepHighlight } from "./tab-search.js";

/** The row an empty menu shows, greyed. */
export const NOTHING_TO_PICK = "nothing to pick";

export type ParmMenuOptions = {
  /** The menu button: the menu opens below it (above when there is no room). */
  readonly anchor: HTMLElement;
  /** What to show, from `parmMenuRows`; none gives one greyed "nothing to pick" row. */
  readonly rows: readonly ParmMenuRow[];
  /** Called with the picked row's token; the menu has closed by then. */
  readonly onPick: (token: string) => void;
  /** Called once when the menu closes, picked or not. */
  readonly onClose: () => void;
};

export type ParmMenu = { readonly close: () => void };

/**
 * Opens a string parm's host menu (ADR 0027) as a fixed-position list on
 * `document.body`, so the panel's redraws leave it in place: one row per
 * choice, a check on those the text holds. A click or Enter picks, the arrows
 * move the highlight, Escape, Tab, a press elsewhere or the window losing focus
 * closes (the anchor's own click is left to the caller). Keys pressed in it stay out of the network view's keymap. Only the
 * DOM; the look is in the Parameter panel's stylesheet (`.ln-parm-menu`).
 */
export function openParmMenu(options: ParmMenuOptions): ParmMenu {
  const { anchor, rows } = options;
  const document = anchor.ownerDocument;
  const ownerWindow = document.defaultView;

  const menu = document.createElement("div");
  menu.className = "ln-parm-menu";
  menu.tabIndex = -1;
  menu.setAttribute("role", "menu");

  const elements: HTMLElement[] = [];
  rows.forEach((row, index) => {
    const item = document.createElement("div");
    item.className = "ln-parm-menu-item";
    item.setAttribute("role", "menuitemcheckbox");
    item.setAttribute("aria-checked", String(row.checked));
    item.dataset["token"] = row.token;
    const check = document.createElement("span");
    check.className = "ln-parm-menu-check";
    check.textContent = row.checked ? "✓" : "";
    const label = document.createElement("span");
    label.textContent = row.label;
    item.append(check, label);
    item.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      pick(row.token);
    });
    // On a move, not on entering: a menu opening under a resting pointer keeps no highlight.
    item.addEventListener("pointermove", () => {
      if (highlight !== index) setHighlight(index);
    });
    elements.push(item);
    menu.append(item);
  });
  if (rows.length === 0) {
    const empty = document.createElement("div");
    empty.className = "ln-parm-menu-item ln-disabled";
    empty.setAttribute("role", "menuitem");
    empty.setAttribute("aria-disabled", "true");
    empty.textContent = NOTHING_TO_PICK;
    menu.append(empty);
  }

  document.body.append(menu);
  place(menu, anchor.getBoundingClientRect(), ownerWindow);

  let highlight = -1;
  let open = true;

  function setHighlight(index: number): void {
    elements[highlight]?.classList.remove("ln-highlight");
    highlight = index;
    const element = elements[highlight];
    element?.classList.add("ln-highlight");
    element?.scrollIntoView({ block: "nearest" });
  }

  function close(): void {
    if (!open) return;
    open = false;
    document.removeEventListener("pointerdown", onOutsidePointer, true);
    ownerWindow?.removeEventListener("blur", close);
    menu.remove();
    options.onClose();
  }

  function pick(token: string): void {
    close();
    options.onPick(token);
  }

  function onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const start = highlight === -1 ? (step === 1 ? 0 : rows.length - 1) : stepHighlight(highlight, step, rows.length);
      if (start !== -1) setHighlight(start);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[highlight];
      if (row !== undefined) pick(row.token);
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    }
  }

  // A press on the anchor is left to it: its click closes the menu.
  function onOutsidePointer(event: PointerEvent): void {
    const target = event.target;
    if (target instanceof Node && (menu.contains(target) || anchor.contains(target))) return;
    // The anchor as a redraw remade it, found by its `data-field`.
    const field = anchor.dataset["field"];
    if (field !== undefined && target instanceof Element && target.closest(`[data-field="${field}"]`) !== null) return;
    close();
  }

  menu.addEventListener("keydown", onKeyDown);
  menu.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("pointerdown", onOutsidePointer, true);
  ownerWindow?.addEventListener("blur", close);
  menu.focus({ preventScroll: true });
  return { close };
}

/** Below the anchor, its right edges lined up; above it when the window has no room below. */
function place(menu: HTMLElement, anchor: DOMRect, ownerWindow: Window | null): void {
  const height = menu.offsetHeight;
  const width = menu.offsetWidth;
  const viewHeight = ownerWindow?.innerHeight ?? Infinity;
  const below = anchor.bottom + 2;
  const top = below + height > viewHeight && anchor.top - 2 - height >= 0 ? anchor.top - 2 - height : below;
  menu.style.top = `${top}px`;
  menu.style.left = `${Math.max(0, anchor.right - width)}px`;
}
