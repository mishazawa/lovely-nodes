// The window's layout as plain data: how the panes are split, where the floating
// Parameter panel is and whether it is open. Pure; applied to the DOM in paneDom.ts and
// kept in localStorage between visits.

export type PaneLayout = {
  /** The left column's (viewport and spreadsheet) share of the width; the network view has the rest. */
  readonly left: number;
  /** The viewport's share of the left column's height; the spreadsheet has the rest. */
  readonly viewport: number;
  /** The floating Parameter panel's width in pixels. */
  readonly parmsWidth: number;
  /** Whether the Parameter panel shows over the network view (P toggles it). */
  readonly parmsOpen: boolean;
};

export const DEFAULT_LAYOUT: PaneLayout = { left: 0.5, viewport: 0.75, parmsWidth: 340, parmsOpen: true };

/** The smallest a pane gets when a splitter is dragged, in pixels. */
export const MIN_PANE = 120;

export const MIN_PARMS_WIDTH = 220;

/**
 * A splitter dragged by `moved` pixels along a size of `total` pixels: the new share
 * of the first pane, keeping both panes at least `MIN_PANE` (or half the size, when
 * the size is smaller than two of them).
 */
export function dragShare(start: number, moved: number, total: number): number {
  if (total <= 0) return start;
  const least = Math.min(MIN_PANE, total / 2) / total;
  return clamp(start + moved / total, least, 1 - least);
}

/** The Parameter panel's width after its left edge moved by `moved` pixels (left is wider), at most `room`. */
export function dragParmsWidth(start: number, moved: number, room: number): number {
  return clamp(start - moved, MIN_PARMS_WIDTH, Math.max(MIN_PARMS_WIDTH, room));
}

/** A stored layout, any field that is missing or wrong taken from the default. */
export function readPaneLayout(text: string | null): PaneLayout {
  if (text === null) return DEFAULT_LAYOUT;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return DEFAULT_LAYOUT;
  }
  if (typeof parsed !== "object" || parsed === null) return DEFAULT_LAYOUT;
  const stored = parsed as Record<string, unknown>;
  return {
    left: share(stored["left"], DEFAULT_LAYOUT.left),
    viewport: share(stored["viewport"], DEFAULT_LAYOUT.viewport),
    parmsWidth: typeof stored["parmsWidth"] === "number" && stored["parmsWidth"] >= MIN_PARMS_WIDTH ? stored["parmsWidth"] : DEFAULT_LAYOUT.parmsWidth,
    parmsOpen: typeof stored["parmsOpen"] === "boolean" ? stored["parmsOpen"] : DEFAULT_LAYOUT.parmsOpen,
  };
}

function share(value: unknown, fallback: number): number {
  return typeof value === "number" && value > 0.05 && value < 0.95 ? value : fallback;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
