import type { ContextMenuItem } from "./context-menu.js";
import { stepHighlight } from "./tab-search.js";

export type ContextMenuOptions = {
  /** The element the menu is placed in; positions are relative to it. */
  readonly container: HTMLElement;
  /** Where the menu opens, in the container's pixels. */
  readonly at: { readonly x: number; readonly y: number };
  /** What to show, from `contextMenuItems`. */
  readonly items: readonly ContextMenuItem[];
  /** Called with the picked item; the menu has closed by then. Also called for a greyed item that has a `note`. */
  readonly onPick: (item: ContextMenuItem) => void;
  /** True for a key press that closes the menu besides Escape (the keymap's `cancel`). */
  readonly isCancel?: (event: KeyboardEvent) => boolean;
  /** Called once when the menu closes, picked or not. */
  readonly onClose: () => void;
};

export type ContextMenu = { readonly close: () => void };

const MENU_WIDTH = 240;

/**
 * Opens the node context menu: one row per item, its key on the right, greyed
 * when unavailable, a separator between groups. A click or Enter picks, the
 * arrows move the highlight over available items, Escape or a click elsewhere
 * closes. Only the DOM; the items come from `contextMenuItems`.
 */
export function openContextMenu(options: ContextMenuOptions): ContextMenu {
  const { container, items } = options;
  const document = container.ownerDocument;

  const menu = document.createElement("div");
  menu.className = "ln-context-menu";
  menu.tabIndex = -1;
  menu.setAttribute("role", "menu");

  const rows: HTMLElement[] = [];
  items.forEach((item, index) => {
    const previous = items[index - 1];
    if (previous !== undefined && previous.group !== item.group) {
      const separator = document.createElement("div");
      separator.className = "ln-context-separator";
      menu.append(separator);
    }
    const row = document.createElement("div");
    row.className = item.enabled ? "ln-context-item" : "ln-context-item ln-disabled";
    row.setAttribute("role", item.checked === null ? "menuitem" : "menuitemcheckbox");
    if (item.checked !== null) row.setAttribute("aria-checked", String(item.checked));
    if (!item.enabled) row.setAttribute("aria-disabled", "true");
    if (item.note !== null) row.title = item.note;
    const check = document.createElement("span");
    check.className = "ln-context-check";
    check.textContent = item.checked === true ? "✓" : "";
    const label = document.createElement("span");
    label.className = "ln-context-label";
    label.textContent = item.label;
    const key = document.createElement("span");
    key.className = "ln-context-key";
    key.textContent = item.key ?? "";
    row.append(check, label, key);
    row.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      pick(item);
    });
    row.addEventListener("pointerenter", () => {
      if (item.enabled) setHighlight(index);
    });
    rows.push(row);
    menu.append(row);
  });

  container.append(menu);
  const x = Math.max(0, Math.min(options.at.x, container.clientWidth - MENU_WIDTH));
  const y = Math.max(0, Math.min(options.at.y, container.clientHeight - menu.offsetHeight));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;

  let highlight = -1;
  let open = true;

  function setHighlight(index: number): void {
    rows[highlight]?.classList.remove("ln-highlight");
    highlight = index;
    rows[highlight]?.classList.add("ln-highlight");
  }

  /** Moves the highlight `step` places, skipping greyed items. */
  function move(step: 1 | -1): void {
    let next = highlight;
    for (let tries = 0; tries < items.length; tries++) {
      next = next === -1 ? (step === 1 ? 0 : items.length - 1) : stepHighlight(next, step, items.length);
      if (items[next]?.enabled === true) {
        setHighlight(next);
        return;
      }
    }
  }

  function close(): void {
    if (!open) return;
    open = false;
    document.removeEventListener("pointerdown", onOutsidePointer, true);
    menu.remove();
    options.onClose();
  }

  function pick(item: ContextMenuItem): void {
    if (!item.enabled && item.note === null) return;
    close();
    options.onPick(item);
  }

  function onKeyDown(event: KeyboardEvent): void {
    // Keys pressed in the menu stay out of the network view's keymap.
    event.stopPropagation();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[highlight];
      if (item !== undefined) pick(item);
    } else if (event.key === "Escape" || options.isCancel?.(event) === true) {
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
  menu.focus({ preventScroll: true });
  return { close };
}
