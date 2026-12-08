export type ColourPaletteOptions = {
  /** The element the palette is placed in; positions are relative to it. */
  readonly container: HTMLElement;
  /** Where it opens, in the container's pixels. */
  readonly at: { readonly x: number; readonly y: number };
  /** The swatches, CSS colours, in order. */
  readonly colours: readonly string[];
  /** The colour the selected nodes share now (highlighted and marked), or null. */
  readonly current: string | null;
  /** Called with the picked colour, or null for Default (the type's colour); the palette has closed by then. */
  readonly onPick: (colour: string | null) => void;
  /** True for a key press that closes the palette besides Escape (the keymap's `cancel`). */
  readonly isCancel?: (event: KeyboardEvent) => boolean;
  /** Called once when the palette closes, picked or not. */
  readonly onClose: () => void;
};

export type ColourPalette = { readonly close: () => void };

/** Swatches per row. */
export const PALETTE_COLUMNS = 6;

/**
 * Where the highlight goes from `index` for an arrow key, over a Default row
 * (index 0) above a grid of `count` swatches (indices 1 to `count`),
 * `PALETTE_COLUMNS` to a row. Up from the first row and down onto it from
 * Default; it stops at the edges.
 */
export function paletteStep(index: number, key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown", count: number): number {
  if (index === 0) return key === "ArrowDown" || key === "ArrowRight" ? Math.min(1, count) : 0;
  const swatch = index - 1;
  const column = swatch % PALETTE_COLUMNS;
  let next = swatch;
  if (key === "ArrowLeft" && column > 0) next = swatch - 1;
  if (key === "ArrowRight" && column < PALETTE_COLUMNS - 1 && swatch + 1 < count) next = swatch + 1;
  if (key === "ArrowUp") return swatch < PALETTE_COLUMNS ? 0 : swatch - PALETTE_COLUMNS + 1;
  if (key === "ArrowDown" && swatch + PALETTE_COLUMNS < count) next = swatch + PALETTE_COLUMNS;
  return next + 1;
}

const SWATCH = 22;
const GAP = 4;
const PADDING = 6;

/**
 * Opens the node colour palette (ADR 0033), Houdini's C: a Default row (back to
 * the type's colour) over a grid of swatches. A click or Enter picks, the arrows
 * move the highlight, Escape or a press elsewhere closes. Only the DOM.
 */
export function openColourPalette(options: ColourPaletteOptions): ColourPalette {
  const { container, colours } = options;
  const document = container.ownerDocument;

  const palette = document.createElement("div");
  palette.className = "ln-colour-palette";
  palette.tabIndex = -1;
  palette.setAttribute("role", "listbox");
  palette.setAttribute("aria-label", "Node colour");

  const cells: HTMLElement[] = [];
  const reset = document.createElement("div");
  reset.className = "ln-colour-default";
  reset.textContent = "Default";
  reset.title = "The node type's colour";
  reset.setAttribute("role", "option");
  cells.push(reset);
  const grid = document.createElement("div");
  grid.className = "ln-colour-grid";
  for (const colour of colours) {
    const swatch = document.createElement("div");
    swatch.className = "ln-colour-swatch";
    swatch.style.background = colour;
    swatch.title = colour;
    swatch.dataset["colour"] = colour;
    swatch.setAttribute("role", "option");
    cells.push(swatch);
    grid.append(swatch);
  }
  palette.append(reset, grid);
  cells.forEach((cell, index) => {
    if ((index === 0 ? null : colours[index - 1]) === options.current) cell.setAttribute("aria-selected", "true");
    cell.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      pick(index);
    });
    cell.addEventListener("pointerenter", () => setHighlight(index));
  });

  container.append(palette);
  const width = PALETTE_COLUMNS * SWATCH + (PALETTE_COLUMNS - 1) * GAP + 2 * PADDING;
  const x = Math.max(0, Math.min(options.at.x, container.clientWidth - width));
  const y = Math.max(0, Math.min(options.at.y, container.clientHeight - palette.offsetHeight));
  palette.style.left = `${x}px`;
  palette.style.top = `${y}px`;

  let highlight = -1;
  let open = true;
  const currentIndex = options.current === null ? 0 : colours.indexOf(options.current) + 1;
  setHighlight(currentIndex > 0 ? currentIndex : 0);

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
    const colour = index === 0 ? null : colours[index - 1];
    if (colour === undefined) return;
    close();
    options.onPick(colour);
  }

  function onKeyDown(event: KeyboardEvent): void {
    // Keys pressed in the palette stay out of the network view's keymap.
    event.stopPropagation();
    const key = event.key;
    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
      event.preventDefault();
      setHighlight(paletteStep(highlight, key, colours.length));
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
