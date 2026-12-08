import type { Path, StringMenuMode } from "@lovely-nodes/core";

/** One choice the host offers for a `string` parm with a `menu` (ADR 0027). */
export type ParmMenuItem = {
  /** The text a pick puts in the parm (or takes out of it, in toggle mode). */
  readonly token: string;
  /** What the menu shows; the token without one. */
  readonly label?: string;
};

/**
 * The host's choices for the `string` parm `parm` of the node at `path`,
 * asked for each time its menu opens, so they may follow what the host cooked
 * (a geometry's groups). An empty list shows a greyed "nothing to pick" row.
 */
export type ParmMenuItems = (path: Path, parm: string) => readonly ParmMenuItem[];

/** One row of an open parm menu. */
export type ParmMenuRow = {
  readonly token: string;
  readonly label: string;
  /** In toggle mode: the text holds the token. In replace mode: the text is the token. */
  readonly checked: boolean;
};

/**
 * The rows of a parm menu over `text`, what the parm holds (null for an
 * expression, which checks nothing).
 */
export function parmMenuRows(mode: StringMenuMode, text: string | null, items: readonly ParmMenuItem[]): ParmMenuRow[] {
  const tokens = text === null ? [] : tokensOf(text);
  const rows: ParmMenuRow[] = [];
  for (const item of items) {
    const checked = text !== null && (mode === "toggle" ? tokens.includes(item.token) : text === item.token);
    rows.push({ token: item.token, label: item.label ?? item.token, checked });
  }
  return rows;
}

/**
 * The parm's text after picking `token`: the token itself in replace mode; in
 * toggle mode, the whitespace-separated tokens of `text` without it when
 * present (every occurrence), else with it added at the end. The result is
 * joined with single spaces.
 */
export function pickParmMenuItem(mode: StringMenuMode, text: string, token: string): string {
  if (mode === "replace") return token;
  const tokens = tokensOf(text);
  if (tokens.includes(token)) return tokens.filter((each) => each !== token).join(" ");
  return [...tokens, token].join(" ");
}

function tokensOf(text: string): string[] {
  return text.split(/\s+/).filter((token) => token !== "");
}
