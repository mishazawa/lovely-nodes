// Rows picked in the spreadsheet, as in a file list: a click picks one row, Shift+click
// the range from the last clicked row, Ctrl/Cmd+click adds or removes one. Pure.

export type RowPicks = {
  /** Picked row numbers, ascending. */
  readonly rows: readonly number[];
  /** The row a Shift+click ranges from: the last one clicked without Shift. */
  readonly anchor: number | undefined;
};

export const NO_ROW_PICKS: RowPicks = { rows: [], anchor: undefined };

export type RowClick = { readonly shift: boolean; readonly toggle: boolean };

export function clickRow(picks: RowPicks, row: number, { shift, toggle }: RowClick): RowPicks {
  if (shift && picks.anchor !== undefined) {
    const low = Math.min(picks.anchor, row);
    const high = Math.max(picks.anchor, row);
    const range: number[] = [];
    for (let at = low; at <= high; at++) range.push(at);
    const rows = toggle ? [...new Set([...picks.rows, ...range])].sort((a, b) => a - b) : range;
    return { rows, anchor: picks.anchor };
  }
  if (toggle) {
    const rows = picks.rows.includes(row) ? picks.rows.filter((picked) => picked !== row) : [...picks.rows, row].sort((a, b) => a - b);
    return { rows, anchor: row };
  }
  return { rows: [row], anchor: row };
}

/** The picks with rows past the end dropped, when the geometry has fewer rows now. */
export function keepRows(picks: RowPicks, total: number): RowPicks {
  if (picks.rows.every((row) => row < total)) return picks;
  return { rows: picks.rows.filter((row) => row < total), anchor: picks.anchor !== undefined && picks.anchor < total ? picks.anchor : undefined };
}
