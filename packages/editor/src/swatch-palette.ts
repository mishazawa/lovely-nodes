/** One cell of a palette: the value its pick gives, its tooltip and how it is drawn. */
export type PaletteSwatch = {
  readonly value: string;
  readonly title: string;
  /** Fills the cell, e.g. with a background colour or a drawing of a shape. */
  readonly paint: (cell: HTMLElement) => void;
};

export type SwatchPaletteOptions = {
  /** The element the palette is placed in; positions are relative to it. */
  readonly container: HTMLElement;
  /** Where it opens, in the container's pixels. */
  readonly at: { readonly x: number; readonly y: number };
  /** What the palette sets, for screen readers, e.g. `Node colour`. */
  readonly label: string;
  /** The Default row's tooltip, e.g. `The node type's colour`. */
  readonly defaultTitle: string;
  /** The swatches, in order. */
  readonly swatches: readonly PaletteSwatch[];
  /** The swatches to a row; `PALETTE_COLUMNS` when left out. */
  readonly columns?: number;
  /** A class added to the palette's own, e.g. to size its cells. */
  readonly className?: string;
  /** The value the selected nodes share now (highlighted and marked), or null. */
  readonly current: string | null;
  /** Called with the picked value, or null for Default (the type's); the palette has closed by then. */
  readonly onPick: (value: string | null) => void;
  /** True for a key press that closes the palette besides Escape (the keymap's `cancel`). */
  readonly isCancel?: (event: KeyboardEvent) => boolean;
  /** Called once when the palette closes, picked or not. */
  readonly onClose: () => void;
};

export type SwatchPalette = { readonly close: () => void };

/** Swatches per row, unless a palette says otherwise. */
export const PALETTE_COLUMNS = 6;

/**
 * Where the highlight goes from `index` for an arrow key, over a Default row
 * (index 0) above a grid of `count` swatches (indices 1 to `count`), `columns`
 * to a row. Up from the first row and down onto it from Default; it stops at
 * the edges.
 */
export function paletteStep(
  index: number,
  key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown",
  count: number,
  columns: number = PALETTE_COLUMNS,
): number {
  if (index === 0) return key === "ArrowDown" || key === "ArrowRight" ? Math.min(1, count) : 0;
  const swatch = index - 1;
  const column = swatch % columns;
  let next = swatch;
  if (key === "ArrowLeft" && column > 0) next = swatch - 1;
  if (key === "ArrowRight" && column < columns - 1 && swatch + 1 < count) next = swatch + 1;
  if (key === "ArrowUp") return swatch < columns ? 0 : swatch - columns + 1;
  if (key === "ArrowDown" && swatch + columns < count) next = swatch + columns;
  return next + 1;
}

/**
 * Opens a palette of the node colours (ADR 0033, Houdini's C) or shapes (ADR
 * 0034, Shift+Z): a Default row (back to the type's) over a grid of swatches.
 * A click or Enter picks, the arrows move the highlight, Escape or a press
 * elsewhere closes. Only the DOM.
 */
export function openSwatchPalette(options: SwatchPaletteOptions): SwatchPalette {
  const { container, swatches } = options;
  const columns = options.columns ?? PALETTE_COLUMNS;
  const document = container.ownerDocument;

  const palette = document.createElement("div");
  palette.className = options.className === undefined ? "ln-palette" : `ln-palette ${options.className}`;
  palette.tabIndex = -1;
  palette.setAttribute("role", "listbox");
  palette.setAttribute("aria-label", options.label);

  const cells: HTMLElement[] = [];
  const reset = document.createElement("div");
  reset.className = "ln-palette-default";
  reset.textContent = "Default";
  reset.title = options.defaultTitle;
  reset.setAttribute("role", "option");
  cells.push(reset);
  const grid = document.createElement("div");
  grid.className = "ln-palette-grid";
  grid.style.gridTemplateColumns = `repeat(${columns}, auto)`;
  for (const swatch of swatches) {
    const cell = document.createElement("div");
    cell.className = "ln-palette-swatch";
    cell.title = swatch.title;
    cell.dataset["value"] = swatch.value;
    cell.setAttribute("role", "option");
    swatch.paint(cell);
    cells.push(cell);
    grid.append(cell);
  }
  palette.append(reset, grid);
  cells.forEach((cell, index) => {
    if (valueAt(index) === options.current) cell.setAttribute("aria-selected", "true");
    cell.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      pick(index);
    });
    cell.addEventListener("pointerenter", () => setHighlight(index));
  });

  container.append(palette);
  const x = Math.max(0, Math.min(options.at.x, container.clientWidth - palette.offsetWidth));
  const y = Math.max(0, Math.min(options.at.y, container.clientHeight - palette.offsetHeight));
  palette.style.left = `${x}px`;
  palette.style.top = `${y}px`;

  let highlight = -1;
  let open = true;
  const currentIndex = options.current === null ? 0 : swatches.findIndex((swatch) => swatch.value === options.current) + 1;
  setHighlight(currentIndex > 0 ? currentIndex : 0);

  function valueAt(index: number): string | null | undefined {
    return index === 0 ? null : swatches[index - 1]?.value;
  }

  function setHighlight(index: number): void {
    cells[highlight]?.classList.remove("ln-highlight");
    highlight = index;
    cells[highlight]?.classList.add("ln-highlight");
  }

  function close(): void {
    if (!open) return;
    open = false;
    document.removeEventListener("pointerdown", onOutsidePointer, true);
    palette.remove();
    options.onClose();
  }

  function pick(index: number): void {
    const value = valueAt(index);
    if (value === undefined) return;
    close();
    options.onPick(value);
  }

  function onKeyDown(event: KeyboardEvent): void {
    // Keys pressed in the palette stay out of the network view's keymap.
    event.stopPropagation();
    const key = event.key;
    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
      event.preventDefault();
      setHighlight(paletteStep(highlight, key, swatches.length, columns));
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      pick(highlight);
    } else if (key === "Escape" || options.isCancel?.(event) === true) {
      event.preventDefault();
      close();
    }
  }

  function onOutsidePointer(event: PointerEvent): void {
    if (event.target instanceof Node && palette.contains(event.target)) return;
    close();
  }

  palette.addEventListener("keydown", onKeyDown);
  palette.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("pointerdown", onOutsidePointer, true);
  palette.focus({ preventScroll: true });
  return { close };
}
