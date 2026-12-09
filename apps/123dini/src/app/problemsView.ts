// The problems panel and the status line under the network view: the scene's notices
// (autosave, Open, stash storage; ADR 0012), the cook's problems (problemLines.ts) and
// the `printf` log. A click on the status line shows or hides the whole list.
import type { CookLog, CookProblem } from "../cook/index.js";
import { make } from "./dom.js";
import { problemLines, statusSummary } from "./problemLines.js";
import type { SceneNotice } from "./sceneFile.js";

/** What the cook reported last: its problems (and the last button press's), and its log. */
export type Reports = { readonly problems: readonly CookProblem[]; readonly logs: readonly CookLog[] };

export type ProblemsView = {
  /** Draw the notices and the reports as they are now. */
  draw(): void;
  /** Add a notice to those shown, and draw. */
  addNotice(notice: SceneNotice): void;
  /** Replace the notices shown, and draw. */
  setNotices(notices: readonly SceneNotice[]): void;
};

/** `initialNotices` are shown from the first draw on; `reports` is read at every draw. */
export function mountProblemsView(panel: HTMLElement, statusLine: HTMLElement, initialNotices: readonly SceneNotice[], reports: () => Reports): ProblemsView {
  let notices = initialNotices;

  statusLine.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    statusLine.classList.toggle("active", !panel.hidden);
  });

  function draw(): void {
    const { problems, logs } = reports();
    const children: HTMLElement[] = [make("div", "panel-title", "Problems")];
    const lines = problemLines(problems);
    if (lines.length === 0 && notices.length === 0) children.push(make("div", "dim", "none"));
    for (const notice of notices) {
      const row = make("div", `problem ${notice.severity}`);
      row.append(make("span", "path", "scene"), make("span", undefined, notice.text));
      children.push(row);
    }
    for (const line of lines) {
      const row = make("div", `problem ${line.severity}`);
      row.append(make("span", "path", line.path), make("span", undefined, line.text));
      children.push(row);
    }
    children.push(make("div", "panel-title", "printf"));
    if (logs.length === 0) children.push(make("div", "dim", "nothing printed"));
    for (const log of logs) {
      children.push(make("div", "path", log.path));
      children.push(make("pre", "log", log.lines.join("\n")));
    }
    panel.replaceChildren(...children);
    const summary = statusSummary(lines, notices, logs.reduce((count, log) => count + log.lines.length, 0));
    statusLine.textContent = summary.text;
    statusLine.dataset["severity"] = summary.severity;
  }

  return {
    draw,
    addNotice(notice) {
      notices = [...notices, notice];
      draw();
    },
    setNotices(next) {
      notices = next;
      draw();
    },
  };
}
