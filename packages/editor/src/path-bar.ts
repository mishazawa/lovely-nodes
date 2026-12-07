import { ROOT, type Path } from "@lovely-nodes/core";
import { pathBarItems } from "./navigation.js";

export type PathBar = {
  /** The bar's element, to place above the network. */
  readonly element: HTMLElement;
  /** Shows the bar for the current network (redrawn only when it is another network). */
  readonly show: (network: Path) => void;
};

/**
 * The path bar above the network view: an ↑ button (as **U**), then `/` and
 * each subnet down to the current network (`/ › grade › flips`). Clicking an
 * ancestor calls `onJump` with its path; the current network is not a button
 * target. Only the DOM; the entries come from `pathBarItems`.
 */
export function createPathBar(document: Document, onJump: (network: Path) => void, onUp: () => void): PathBar {
  const element = document.createElement("nav");
  element.className = "ln-path-bar";
  element.setAttribute("aria-label", "Network path");
  // A press here must not start a gesture or move focus away from the view.
  element.addEventListener("pointerdown", (event) => event.preventDefault());

  /** The network the bar shows; it is rebuilt only for another one, so a click's button outlives redraws made by its press. */
  let shown: Path | null = null;

  function show(network: Path): void {
    if (network === shown) return;
    shown = network;
    const up = button("↑", "Up to the parent network (U)", network === ROOT, onUp);
    up.classList.add("ln-up");
    const parts: HTMLElement[] = [up];
    pathBarItems(network).forEach((item, index) => {
      if (index > 0) {
        const separator = document.createElement("span");
        separator.className = "ln-sep";
        separator.textContent = "›";
        parts.push(separator);
      }
      const crumb = button(item.label, item.network, item.current, () => onJump(item.network));
      crumb.dataset["network"] = item.network;
      if (item.current) {
        crumb.classList.add("ln-current");
        crumb.setAttribute("aria-current", "location");
      }
      parts.push(crumb);
    });
    element.replaceChildren(...parts);
  }

  function button(label: string, title: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
    const created = document.createElement("button");
    created.type = "button";
    created.textContent = label;
    created.title = title;
    created.disabled = disabled;
    created.tabIndex = -1;
    created.addEventListener("click", onClick);
    return created;
  }

  return { element, show };
}
