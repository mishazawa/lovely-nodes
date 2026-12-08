// The spreadsheet panel: a class switcher (points, vertices, primitives, detail), a title
// with the node and its counts, and a table of the geometry (spreadsheet.ts) whose rows
// are virtual: only those in view are built, with spacers above and below that keep the
// scroll height. A click on a row picks it (rowPicks.ts): Shift a range, Ctrl/Cmd one more.
import type { Path } from "@lovely-nodes/core";
import type { ElementClass, Geometry } from "../geometry/index.js";
import type { ComponentSelection } from "../viewport/index.js";
import { make } from "./dom.js";
import { oncePerFrame } from "./oncePerFrame.js";
import { NO_ROW_PICKS, clickRow, keepRows, type RowPicks } from "./rowPicks.js";
import { spreadsheetTable, visibleRows } from "./spreadsheet.js";

const CLASSES: readonly { readonly elementClass: ElementClass; readonly label: string }[] = [
  { elementClass: "point", label: "Points" },
  { elementClass: "vertex", label: "Vertices" },
  { elementClass: "primitive", label: "Primitives" },
  { elementClass: "detail", label: "Detail" },
];

/** The height of one spreadsheet row in pixels; `.sheet tbody tr` in style.css matches it. */
const SHEET_ROW_HEIGHT = 18;

/** What the spreadsheet shows: its node (ADR 0010), the node whose geometry that is, and the display node. */
export type SheetShown = {
  readonly display: Path | undefined;
  readonly sheet: Path | undefined;
  readonly sheetNode: Path | undefined;
  readonly sheetGeometry: Geometry | undefined;
};

export type SheetView = {
  /** Draw the spreadsheet of the last cook; undefined before the first. */
  draw(shown: SheetShown | undefined): void;
};

/**
 * `onPick` hears the rows picked while the spreadsheet shows the display geometry's points
 * or primitives, so the viewport can pick them too.
 */
export function mountSheetView(sheet: HTMLElement, onPick: (selection: ComponentSelection) => void): SheetView {
  let shown: SheetShown | undefined;
  let shownClass: ElementClass = "point";
  let body: HTMLTableSectionElement | undefined;
  let columnCount = 1;
  /** Rows picked, and which node's which class they are rows of. */
  let rowPicks: RowPicks = NO_ROW_PICKS;
  let rowPicksOf = "";

  function draw(): void {
    const bar = make("div", "sheet-bar");
    for (const { elementClass, label } of CLASSES) {
      const button = make("button", elementClass === shownClass ? "active" : undefined, label);
      button.type = "button";
      button.addEventListener("click", () => {
        shownClass = elementClass;
        sheet.scrollTop = 0;
        rowPicks = NO_ROW_PICKS;
        draw();
      });
      bar.append(button);
    }

    const geometry = shown?.sheetGeometry;
    body = undefined;
    if (shown === undefined || geometry === undefined) {
      bar.append(make("span", "sheet-title", shown?.sheet === undefined ? "no display node" : `${shown.sheet}: nothing to show`));
      sheet.replaceChildren(bar);
      return;
    }
    const header = spreadsheetTable(geometry, shownClass, { start: 0, count: 0 });
    const picksOf = `${shown.sheetNode ?? shown.sheet ?? ""} ${shownClass}`;
    if (picksOf !== rowPicksOf) {
      rowPicks = NO_ROW_PICKS;
      rowPicksOf = picksOf;
    }
    rowPicks = keepRows(rowPicks, header.total);
    const counts = `${geometry.points.count} points, ${geometry.vertices.count} vertices, ${geometry.primitives.count} primitives`;
    const which = shown.sheet === shown.display ? "" : " (selected)";
    bar.append(make("span", "sheet-title", `${shown.sheetNode ?? shown.sheet ?? ""}${which} · ${counts}`));

    const head = make("tr");
    for (const column of header.columns) head.append(make("th", undefined, column));
    const tableElement = make("table");
    const thead = make("thead");
    thead.append(head);
    body = make("tbody");
    columnCount = header.columns.length;
    tableElement.append(thead, body);
    sheet.replaceChildren(bar, tableElement);
    drawRows();
  }

  /** Builds only the rows in view, with spacers above and below that keep the scroll height. */
  function drawRows(): void {
    const geometry = shown?.sheetGeometry;
    if (body === undefined || geometry === undefined) return;
    const total = spreadsheetTable(geometry, shownClass, { start: 0, count: 0 }).total;
    const window = visibleRows(sheet.scrollTop, sheet.clientHeight, SHEET_ROW_HEIGHT, total);
    const table = spreadsheetTable(geometry, shownClass, window);
    const rows: HTMLElement[] = [spacer(table.start * SHEET_ROW_HEIGHT)];
    const picked = new Set(rowPicks.rows);
    table.rows.forEach((row, index) => {
      const number = table.start + index;
      const tr = make("tr", picked.has(number) ? "picked" : undefined);
      tr.dataset["row"] = String(number);
      for (const cell of row) tr.append(make("td", undefined, cell));
      rows.push(tr);
    });
    rows.push(spacer((table.total - table.start - table.rows.length) * SHEET_ROW_HEIGHT));
    body.replaceChildren(...rows);
  }

  function spacer(height: number): HTMLElement {
    const tr = make("tr", "sheet-spacer");
    const td = make("td");
    td.colSpan = columnCount;
    tr.style.height = `${height}px`;
    tr.append(td);
    return tr;
  }

  const requestRows = oncePerFrame((callback) => requestAnimationFrame(callback));
  sheet.addEventListener("scroll", () => requestRows(drawRows));

  sheet.addEventListener("click", (event) => {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>("tbody tr[data-row]") : null;
    if (row === null) return;
    rowPicks = clickRow(rowPicks, Number(row.dataset["row"]), { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey });
    drawRows();
    if (shown !== undefined && shown.sheet === shown.display && (shownClass === "point" || shownClass === "primitive")) {
      onPick({ type: shownClass, elements: rowPicks.rows });
    }
  });

  return {
    draw(next) {
      shown = next;
      draw();
    },
  };
}
