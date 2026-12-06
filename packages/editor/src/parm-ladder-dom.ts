import { LADDER_RUNG_HEIGHT, rungLabel, type Ladder } from "./parm-ladder.js";

/** Width of the ladder overlay, in px; the press point is at its centre. */
const LADDER_WIDTH = 64;

export type LadderOverlay = {
  /** Highlights the selected rung and shows the live value beside it. */
  readonly update: (ladder: Ladder) => void;
  readonly remove: () => void;
};

/**
 * Draws a ladder as a fixed-position column of rungs on `document.body`,
 * placed so the rung `1` sits under the press point (`ladder.origin`, screen
 * px). The live value is shown to the right of the selected rung. The look is
 * in the Parameter panel's stylesheet (`.ln-parm-ladder`).
 */
export function showLadder(document: Document, ladder: Ladder): LadderOverlay {
  const root = document.createElement("div");
  root.className = "ln-parm-ladder";
  const one = ladder.rungs.indexOf(1);
  root.style.left = `${ladder.origin.x - LADDER_WIDTH / 2}px`;
  root.style.top = `${ladder.origin.y - (one + 0.5) * LADDER_RUNG_HEIGHT}px`;
  root.style.width = `${LADDER_WIDTH}px`;

  const rungs = ladder.rungs.map((step) => {
    const rung = document.createElement("div");
    rung.className = "ln-ladder-rung";
    rung.style.height = `${LADDER_RUNG_HEIGHT}px`;
    rung.textContent = rungLabel(step);
    root.append(rung);
    return rung;
  });
  const value = document.createElement("div");
  value.className = "ln-ladder-value";
  value.style.height = `${LADDER_RUNG_HEIGHT}px`;
  root.append(value);
  document.body.append(root);

  function update(next: Ladder): void {
    rungs.forEach((rung, index) => rung.classList.toggle("ln-selected", index === next.rung));
    value.textContent = String(next.value);
    value.style.top = `${next.rung * LADDER_RUNG_HEIGHT}px`;
  }

  update(ladder);
  return { update, remove: () => root.remove() };
}
