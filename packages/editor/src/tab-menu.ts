import type { NodeTypeRef, NodeTypeRegistry, PortType } from "@lovely-nodes/core";
import { iconReady, isImage, type NodeIcon } from "./node-icon.js";
import type { NodeTool } from "./node-tool.js";
import { stepHighlight, tabMenuItems, type TabMenuItem } from "./tab-search.js";

export type TabMenuOptions = {
  /** The element the menu is placed in; positions are relative to it. */
  readonly container: HTMLElement;
  /** Where the menu opens, in the container's pixels. */
  readonly at: { readonly x: number; readonly y: number };
  readonly types: NodeTypeRegistry;
  /**
   * The selected node's output type (see `tabFilterOutputType`). When set, the
   * menu offers only types with an input accepting it, and a "Show all types"
   * checkbox lifts the filter. Null or left out offers every type.
   */
  readonly outputType?: PortType | null;
  /**
   * A wire is selected and the new node goes into it: types without an input
   * or without an output are left out, "Show all types" or not.
   */
  readonly through?: boolean;
  /**
   * Called with the picked type, before the menu closes (so a pick that closes
   * the menu itself, as `node/add` does, comes before `onClose`).
   */
  readonly onPick: (nodeType: NodeTypeRef) => void;
  /**
   * The host's node tools (ADR 0030), listed among the types while the port
   * filter is off (see `tabMenuItems`). None when left out.
   */
  readonly tools?: readonly NodeTool[];
  /**
   * The host's picture for a type's `icon` id (ADR 0032), shown beside its
   * label. With it every row has an icon slot (empty for a type without an icon
   * or a tool), so the labels line up; without it rows have none.
   */
  readonly nodeIcon?: NodeIcon;
  /** Called with the picked tool, before the menu closes, as `onPick` is. */
  readonly onPickTool?: (tool: NodeTool) => void;
  /** Called once when the menu closes, picked or not. */
  readonly onClose: () => void;
};

export type TabMenu = { readonly close: () => void };

const MENU_WIDTH = 230;
const MENU_MAX_HEIGHT = 280;
/** The side of a row's icon, in CSS pixels. */
const ICON_PIXELS = 16;

/**
 * Opens the Tab menu: a search field and the matching node types. Typing
 * filters, the arrows move the highlight, Enter or a click picks, Escape, Tab
 * or a click elsewhere closes. With an `outputType`, a "Show all types"
 * checkbox under the search toggles the port filter. Node tools are rows like
 * the types, marked `ln-tab-tool`. Filtering is
 * `tabMenuItems`; this is only the DOM.
 */
export function openTabMenu(options: TabMenuOptions): TabMenu {
  const { container, types } = options;
  const tools = options.tools ?? [];
  const outputType = options.outputType ?? null;
  const through = options.through === true;
  const document = container.ownerDocument;

  const menu = document.createElement("div");
  menu.className = "ln-tab-menu";
  const search = document.createElement("input");
  search.type = "text";
  search.placeholder = "Search nodes…";
  search.autocomplete = "off";
  search.spellcheck = false;
  const list = document.createElement("div");
  list.className = "ln-tab-list";
  menu.append(search);

  // Shown only while a selection narrows the list, so creating an unconnected
  // node (a second source, say) stays one click away.
  const showAll = document.createElement("input");
  showAll.type = "checkbox";
  const showAllText = document.createElement("span");
  if (outputType !== null) {
    const toggle = document.createElement("label");
    toggle.className = "ln-tab-filter";
    toggle.title = `Without this, only node types with an input accepting ${outputType} are listed`;
    toggle.append(showAll, showAllText);
    menu.append(toggle);
    showAll.addEventListener("change", () => {
      fill();
      search.focus({ preventScroll: true });
    });
  }
  menu.append(list);

  const x = Math.max(0, Math.min(options.at.x, container.clientWidth - MENU_WIDTH));
  const y = Math.max(0, Math.min(options.at.y, container.clientHeight - MENU_MAX_HEIGHT));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  container.append(menu);

  let items: TabMenuItem[] = [];
  let highlight = 0;
  let open = true;

  function fill(): void {
    items = tabMenuItems(types, search.value, { outputType, showAll: showAll.checked, through }, tools);
    if (outputType !== null) {
      const hidden = tabMenuItems(types, search.value, { outputType: null, showAll: false, through }, tools).length - items.length;
      showAllText.textContent = showAll.checked || hidden === 0 ? "Show all types" : `Show all types (${hidden} hidden)`;
    }
    highlight = items.length === 0 ? -1 : Math.min(Math.max(highlight, 0), items.length - 1);
    list.replaceChildren();
    if (items.length === 0) {
      const none = document.createElement("div");
      none.className = "ln-tab-none";
      none.textContent = "No match";
      list.append(none);
      return;
    }
    items.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = index === highlight ? "ln-tab-item ln-highlight" : "ln-tab-item";
      if (item.kind === "tool") row.classList.add("ln-tab-tool");
      const label = document.createElement("span");
      label.textContent = item.label;
      // The short name the new node is named after (`hflip`), dimmed; the description and full reference on hover.
      const name = document.createElement("span");
      name.className = "ln-tab-ref";
      name.textContent = item.name;
      row.title = rowTitle(item);
      if (options.nodeIcon !== undefined) row.append(iconSlot(item, options.nodeIcon));
      row.append(label, name);
      row.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        pick(item);
      });
      list.append(row);
    });
    list.children[highlight]?.scrollIntoView({ block: "nearest" });
  }

  function close(): void {
    if (!open) return;
    open = false;
    document.removeEventListener("pointerdown", onOutsidePointer, true);
    menu.remove();
    options.onClose();
  }

  function pick(item: TabMenuItem): void {
    if (item.kind === "type") options.onPick(item.nodeType);
    else options.onPickTool?.(item.tool);
    close();
  }

  /** A row's icon (ADR 0032): the type's picture drawn on a small canvas, or an empty slot; an image still loading is drawn when it loads. */
  function iconSlot(item: TabMenuItem, nodeIcon: NodeIcon): HTMLElement {
    const slot = document.createElement("span");
    slot.className = "ln-tab-icon";
    const id = item.kind === "type" ? types[item.nodeType]?.icon : undefined;
    const picture = id === undefined ? null : nodeIcon(id);
    if (picture === null) return slot;
    const ratio = document.defaultView?.devicePixelRatio ?? 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(ICON_PIXELS * ratio);
    canvas.height = Math.round(ICON_PIXELS * ratio);
    const paint = (): void => {
      if (iconReady(picture)) canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    };
    if (!iconReady(picture) && isImage(picture)) picture.addEventListener("load", paint, { once: true });
    paint();
    slot.append(canvas);
    return slot;
  }

  /** The hover text: the description, then the full reference (a tool's name). */
  function rowTitle(item: TabMenuItem): string {
    const description = item.kind === "type" ? types[item.nodeType]?.description : item.tool.description;
    const reference = item.kind === "type" ? item.nodeType : `tool ${item.name}`;
    return description === undefined ? reference : `${description}\n\n${reference}`;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      highlight = stepHighlight(highlight, event.key === "ArrowDown" ? 1 : -1, items.length);
      fill();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[highlight];
      if (item !== undefined) pick(item);
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    }
    // Keys typed into the search stay out of the network view's keymap.
    event.stopPropagation();
  }

  function onOutsidePointer(event: PointerEvent): void {
    if (event.target instanceof Node && menu.contains(event.target)) return;
    close();
  }

  search.addEventListener("input", () => {
    highlight = 0;
    fill();
  });
  search.addEventListener("keydown", onKeyDown);
  document.addEventListener("pointerdown", onOutsidePointer, true);

  fill();
  search.focus({ preventScroll: true });
  return { close };
}
