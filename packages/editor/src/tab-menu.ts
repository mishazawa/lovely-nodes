import type { NodeTypeRef, NodeTypeRegistry, PortType } from "@lovely-nodes/core";
import { iconReady, isImage, type NodeIcon } from "./node-icon.js";
import type { NodeTool } from "./node-tool.js";
import { stepHighlight, tabMenuItems, type TabMenuItem } from "./tab-search.js";
import { submenuPlacement, tabMenuLevel, type SubmenuSide, type TabMenuRow, type TabMenuSubmenu } from "./tab-tree.js";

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
  readonly outputType?: PortType | null | undefined;
  /**
   * A wire is selected and the new node goes into it: types without an input
   * or without an output are left out, "Show all types" or not.
   */
  readonly through?: boolean | undefined;
  /**
   * Called with the picked type, before the menu closes (so a pick that closes
   * the menu itself, as `node/add` does, comes before `onClose`).
   */
  readonly onPick: (nodeType: NodeTypeRef) => void;
  /**
   * The host's node tools (ADR 0030), listed among the types while the port
   * filter is off (see `tabMenuItems`). None when left out.
   */
  readonly tools?: readonly NodeTool[] | undefined;
  /**
   * The host's picture for a type's `icon` id (ADR 0032), shown beside its
   * label. With it every row has an icon slot (empty for a type without an icon
   * or a tool), so the labels line up; without it rows have none.
   */
  readonly nodeIcon?: NodeIcon | undefined;
  /** Called with the picked tool, before the menu closes, as `onPick` is. */
  readonly onPickTool?: ((tool: NodeTool) => void) | undefined;
  /** Called once when the menu closes, picked or not. */
  readonly onClose: () => void;
};

export type TabMenu = { readonly close: () => void };

const MENU_WIDTH = 230;
const MENU_MAX_HEIGHT = 280;
/** The side of a row's icon, in CSS pixels. */
const ICON_PIXELS = 16;
/** The menu's padding plus its border: a submenu panel's first row lines up with the row it opens from. */
const MENU_INSET = 7;
/** The menu's border: a panel inside it is placed from inside the border. */
const MENU_BORDER = 1;
/**
 * How long the pointer rests on another row before the open submenu changes,
 * so a diagonal move from a submenu row into its panel, across its neighbours,
 * keeps it open.
 */
const HOVER_DELAY_MS = 150;

/**
 * One list of the menu: the top level (the menu itself) or an open submenu's
 * panel beside it. `x`, `y` and `side` place the next panel.
 */
type Level = {
  readonly path: readonly string[];
  readonly rows: readonly TabMenuRow[];
  highlight: number;
  readonly panel: HTMLElement;
  readonly list: HTMLElement;
  readonly x: number;
  readonly y: number;
  readonly side: SubmenuSide;
};

/**
 * Opens the Tab menu: a search field and the matching node types. Typing
 * filters, the arrows move the highlight, Enter or a click picks, Escape, Tab
 * or a click elsewhere closes. With an `outputType`, a "Show all types"
 * checkbox under the search toggles the port filter. Node tools are rows like
 * the types, marked `ln-tab-tool`. While nothing is typed, types and tools
 * with a `category` sit in submenus (ADR 0039), cascading as in Houdini: a
 * submenu opens in a panel beside its row on hover, a click, Enter or the
 * right arrow; the left arrow closes it. Filtering is `tabMenuItems`, the
 * submenus `tabMenuLevel` and their place `submenuPlacement`; this is only the DOM.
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

  /** What the menu offers now: filtered by port, ranked by the query. */
  let offered: TabMenuItem[] = [];
  /** The top level, then each open submenu, outermost first. */
  let levels: Level[] = [];
  /** The level the keys act on. */
  let focus = 0;
  let hoverTimer: ReturnType<typeof setTimeout> | null = null;
  let open = true;

  /** Whether the submenus show: nothing is typed. Typing searches every type, flat. */
  function browsing(): boolean {
    return search.value.trim() === "";
  }

  /** Lists the top level afresh from the search and the port filter, closing any submenu. */
  function fill(): void {
    offered = tabMenuItems(types, search.value, { outputType, showAll: showAll.checked, through }, tools);
    if (outputType !== null) {
      const hidden = tabMenuItems(types, search.value, { outputType: null, showAll: false, through }, tools).length - offered.length;
      showAllText.textContent = showAll.checked || hidden === 0 ? "Show all types" : `Show all types (${hidden} hidden)`;
    }
    const rows: readonly TabMenuRow[] = browsing() ? tabMenuLevel(types, offered, []) : offered;
    const highlight = rows.length === 0 ? -1 : Math.min(Math.max(levels[0]?.highlight ?? 0, 0), rows.length - 1);
    closeAfter(0);
    levels = [{ path: [], rows, highlight, panel: menu, list, x, y, side: "right" }];
    focus = 0;
    fillList(0);
    paint();
  }

  function fillList(index: number): void {
    const level = levels[index];
    if (level === undefined) return;
    level.list.replaceChildren();
    if (level.rows.length === 0) {
      const none = document.createElement("div");
      none.className = "ln-tab-none";
      none.textContent = "No match";
      level.list.append(none);
      return;
    }
    level.rows.forEach((row, rowIndex) => {
      const element = row.kind === "submenu" ? submenuRow(row) : itemRow(row);
      element.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        if (row.kind === "submenu") openSubmenu(index, rowIndex, false);
        else pick(row);
      });
      element.addEventListener("pointerenter", () => hoverRow(index, rowIndex));
      level.list.append(element);
    });
  }

  function itemRow(item: TabMenuItem): HTMLElement {
    const row = document.createElement("div");
    row.className = "ln-tab-item";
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
    return row;
  }

  function submenuRow(submenu: TabMenuSubmenu): HTMLElement {
    const row = document.createElement("div");
    row.className = "ln-tab-item ln-tab-submenu";
    const label = document.createElement("span");
    label.textContent = submenu.label;
    const arrow = document.createElement("span");
    arrow.className = "ln-tab-ref";
    arrow.textContent = "▸";
    // An empty icon slot, so its label lines up with the rows' labels.
    if (options.nodeIcon !== undefined) row.append(emptyIconSlot());
    row.append(label, arrow);
    return row;
  }

  /** Marks each level's highlighted row and each open submenu's row, and keeps the focused one in sight. */
  function paint(): void {
    levels.forEach((level, index) => {
      const next = levels[index + 1];
      Array.from(level.list.children).forEach((element, rowIndex) => {
        const row = level.rows[rowIndex];
        element.classList.toggle("ln-highlight", rowIndex === level.highlight);
        element.classList.toggle("ln-open", next !== undefined && row?.kind === "submenu" && samePath(row.path, next.path));
      });
    });
    const focused = levels[focus];
    focused?.list.children[focused.highlight]?.scrollIntoView({ block: "nearest" });
  }

  /** Closes the submenus deeper than level `index`. */
  function closeAfter(index: number): void {
    for (const level of levels.splice(index + 1)) level.panel.remove();
  }

  /**
   * Opens the submenu at row `rowIndex` of level `index` in a panel beside it,
   * closing any other open at that depth; with `enter`, the keys move into it.
   */
  function openSubmenu(index: number, rowIndex: number, enter: boolean): void {
    cancelHover();
    const level = levels[index];
    const row = level?.rows[rowIndex];
    if (level === undefined || row?.kind !== "submenu") return;
    level.highlight = rowIndex;
    const already = levels[index + 1];
    if (already === undefined || !samePath(already.path, row.path)) {
      closeAfter(index);
      levels.push(submenuLevel(level, rowIndex, row));
      fillList(index + 1);
      placeLevel(index + 1);
    }
    const opened = levels[index + 1];
    if (enter && opened !== undefined) {
      focus = index + 1;
      opened.highlight = opened.rows.length === 0 ? -1 : 0;
    } else {
      focus = index;
    }
    paint();
  }

  /** A submenu's panel, appended to the menu (a press inside it is a press inside the menu) and placed by `placeLevel`. */
  function submenuLevel(parent: Level, rowIndex: number, submenu: TabMenuSubmenu): Level {
    const panel = document.createElement("div");
    panel.className = "ln-tab-panel";
    const panelList = document.createElement("div");
    panelList.className = "ln-tab-list";
    panel.append(panelList);
    panel.addEventListener("pointerenter", cancelHover);
    menu.append(panel);
    const rowElement = parent.list.children[rowIndex];
    const rowTop = rowElement === undefined ? 0 : rowElement.getBoundingClientRect().top - parent.panel.getBoundingClientRect().top;
    return {
      path: submenu.path,
      rows: tabMenuLevel(types, offered, submenu.path),
      highlight: -1,
      panel,
      list: panelList,
      // Where it opens from, until `placeLevel` measures it.
      x: parent.x,
      y: parent.y + rowTop - MENU_INSET,
      side: parent.side,
    };
  }

  /** Places level `index`'s panel beside its parent, now that its height is known. */
  function placeLevel(index: number): void {
    const level = levels[index];
    const parent = levels[index - 1];
    if (level === undefined || parent === undefined) return;
    const place = submenuPlacement({
      parent: { x: parent.x, y: parent.y, width: parent.panel.offsetWidth },
      rowTop: level.y,
      width: level.panel.offsetWidth,
      height: level.panel.offsetHeight,
      bounds: { width: container.clientWidth, height: container.clientHeight },
      side: parent.side,
    });
    level.panel.style.left = `${place.x - x - MENU_BORDER}px`;
    level.panel.style.top = `${place.y - y - MENU_BORDER}px`;
    levels[index] = { ...level, x: place.x, y: place.y, side: place.side };
  }

  /**
   * The pointer entered row `rowIndex` of level `index`: it is highlighted at
   * once; after a short rest a submenu row opens and any other row closes the
   * deeper submenus (`HOVER_DELAY_MS`).
   */
  function hoverRow(index: number, rowIndex: number): void {
    cancelHover();
    const level = levels[index];
    const row = level?.rows[rowIndex];
    if (level === undefined || row === undefined) return;
    // Back on the row of the submenu that is open: it stays, and so does its highlight above.
    for (let outer = 0; outer < index; outer++) keepOpenRowHighlighted(outer);
    level.highlight = rowIndex;
    focus = index;
    const next = levels[index + 1];
    if (row.kind === "submenu" && next !== undefined && samePath(row.path, next.path)) {
      closeAfter(index + 1);
      paint();
      return;
    }
    paint();
    if (row.kind !== "submenu" && next === undefined) return;
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      if (!open) return;
      if (row.kind === "submenu") openSubmenu(index, rowIndex, false);
      else {
        closeAfter(index);
        paint();
      }
    }, HOVER_DELAY_MS);
  }

  /** Highlights, in level `index`, the row of the submenu open beside it. */
  function keepOpenRowHighlighted(index: number): void {
    const level = levels[index];
    const next = levels[index + 1];
    if (level === undefined || next === undefined) return;
    const openRow = level.rows.findIndex((row) => row.kind === "submenu" && samePath(row.path, next.path));
    if (openRow !== -1) level.highlight = openRow;
  }

  function cancelHover(): void {
    if (hoverTimer !== null) clearTimeout(hoverTimer);
    hoverTimer = null;
  }

  function close(): void {
    if (!open) return;
    open = false;
    cancelHover();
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

  /** An icon slot holding no picture, for a submenu row. */
  function emptyIconSlot(): HTMLElement {
    const slot = document.createElement("span");
    slot.className = "ln-tab-icon";
    return slot;
  }

  /** The hover text: the description, then the full reference (a tool's name). */
  function rowTitle(item: TabMenuItem): string {
    const description = item.kind === "type" ? types[item.nodeType]?.description : item.tool.description;
    const reference = item.kind === "type" ? item.nodeType : `tool ${item.name}`;
    return description === undefined ? reference : `${description}\n\n${reference}`;
  }

  function onKeyDown(event: KeyboardEvent): void {
    const level = levels[focus];
    const row = level?.rows[level.highlight];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      cancelHover();
      if (level !== undefined) {
        level.highlight = stepHighlight(level.highlight, event.key === "ArrowDown" ? 1 : -1, level.rows.length);
        closeAfter(focus);
      }
      paint();
    } else if (event.key === "ArrowRight" && row?.kind === "submenu") {
      event.preventDefault();
      openSubmenu(focus, level?.highlight ?? 0, true);
    } else if (event.key === "ArrowLeft" && focus > 0) {
      event.preventDefault();
      cancelHover();
      closeAfter(focus - 1);
      focus -= 1;
      paint();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (row?.kind === "submenu") openSubmenu(focus, level?.highlight ?? 0, true);
      else if (row !== undefined) pick(row);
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
    if (levels[0] !== undefined) levels[0].highlight = 0;
    fill();
  });
  search.addEventListener("keydown", onKeyDown);
  document.addEventListener("pointerdown", onOutsidePointer, true);

  fill();
  search.focus({ preventScroll: true });
  return { close };
}

function samePath(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((level, index) => level === b[index]);
}
