// The pane layout's DOM edge: applies the layout (paneLayout.ts) to the grid, keeps it in
// localStorage, and mounts the splitters and the Parameter panel's toggle (P or the
// Parameters button, as in Houdini's network editor).
import { element } from "./dom.js";
import { DEFAULT_LAYOUT, dragParmsWidth, dragShare, readPaneLayout, type PaneLayout } from "./paneLayout.js";
import { mountSplitter } from "./splitter.js";

/** Where the pane layout is kept between visits. */
const LAYOUT_KEY = "123dini.layout";

function readStoredLayout(): PaneLayout {
  try {
    return readPaneLayout(localStorage.getItem(LAYOUT_KEY));
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

export function mountPanes(): void {
  let layout = readStoredLayout();

  /** Applies the layout to the panes and keeps it. */
  function setLayout(next: PaneLayout): void {
    layout = next;
    element("app").style.gridTemplateColumns = `minmax(0, ${layout.left}fr) auto minmax(0, ${1 - layout.left}fr)`;
    element("left").style.gridTemplateRows = `minmax(0, ${layout.viewport}fr) auto minmax(0, ${1 - layout.viewport}fr)`;
    const pane = element("parms-pane");
    pane.style.width = `${layout.parmsWidth}px`;
    pane.hidden = !layout.parmsOpen;
    element("parms-toggle").classList.toggle("active", layout.parmsOpen);
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      // Storage full or off: the layout lasts for this visit.
    }
  }

  setLayout(layout);

  // The splitters: between the columns, between the viewport and the spreadsheet, and the Parameter panel's left edge.
  let from = layout;
  let size = 0;
  mountSplitter(element("split-columns"), "x", {
    start: () => ((from = layout), (size = element("app").clientWidth)),
    move: (moved) => setLayout({ ...layout, left: dragShare(from.left, moved, size) }),
    end: () => undefined,
  });
  mountSplitter(element("split-sheet"), "y", {
    start: () => ((from = layout), (size = element("left").clientHeight)),
    move: (moved) => setLayout({ ...layout, viewport: dragShare(from.viewport, moved, size) }),
    end: () => undefined,
  });
  mountSplitter(element("split-parms"), "x", {
    start: () => ((from = layout), (size = element("right").clientWidth - 16)),
    move: (moved) => setLayout({ ...layout, parmsWidth: dragParmsWidth(from.parmsWidth, moved, size) }),
    end: () => undefined,
  });

  /** P over anything but a text field shows or hides the Parameter panel. */
  const toggleParms = (): void => setLayout({ ...layout, parmsOpen: !layout.parmsOpen });
  element("parms-toggle").addEventListener("click", toggleParms);
  window.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "p" || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (isTextField(event.target)) return;
    event.preventDefault();
    toggleParms();
  });

}
