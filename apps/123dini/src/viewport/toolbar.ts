// The display toolbar (ADR 0018): a vertical strip of icon buttons along the right edge
// of the viewport. DOM edge: what each button does is the viewport's (`ToolbarItem`).
import type { Projection } from "./camera.js";
import type { DisplayOptions } from "./displayOptions.js";

export type ToolbarItem = {
  /** For tests and styles: `data-item` on the button. */
  readonly id: string;
  /** The tooltip, with the key when there is one. */
  readonly title: string;
  /** An SVG drawn in `currentColor`, 16 × 16. */
  readonly icon: string;
  /** Whether the button shows as on, for options that toggle; omitted for actions. */
  readonly active?: (options: DisplayOptions) => boolean;
  /** For a button that cycles a mode: the mode now, shown as `data-state` and after the title. */
  readonly state?: (options: DisplayOptions) => string;
  readonly press: () => void;
};

export type Toolbar = {
  /** Show which buttons are on for these options. */
  refresh(options: DisplayOptions): void;
  dispose(): void;
};

export function mountToolbar(container: HTMLElement, items: readonly ToolbarItem[]): Toolbar {
  const strip = document.createElement("div");
  strip.className = "viewport-toolbar";
  const buttons = items.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    setTip(button, item.title);
    button.dataset["item"] = item.id;
    button.innerHTML = item.icon;
    // Keep focus on the canvas, so viewport keys go on working after a click.
    button.addEventListener("pointerdown", (event) => event.preventDefault());
    button.addEventListener("click", () => item.press());
    strip.append(button);
    return { item, button };
  });
  container.append(strip);
  return {
    refresh(options) {
      for (const { item, button } of buttons) {
        const state = item.state?.(options);
        if (state !== undefined) {
          button.dataset["state"] = state;
          setTip(button, `${item.title}: ${state}`);
        }
        const on = item.active?.(options);
        if (on === undefined) continue;
        button.classList.toggle("active", on);
        button.setAttribute("aria-pressed", String(on));
      }
    },
    dispose: () => strip.remove(),
  };
}

/**
 * A button's tooltip: drawn by style.css from `data-tip` at once on hover, beside the
 * strip (a native `title` waits a second and covers the view), and read out as its label.
 */
export function setTip(button: HTMLElement, text: string): void {
  button.dataset["tip"] = text;
  button.setAttribute("aria-label", text);
}

const svg = (body: string) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">${body}</svg>`;

/** The toolbar's icons: our own, simple line drawings. */
export const ICONS = {
  points: svg('<circle cx="4" cy="4" r="1.4" fill="currentColor"/><circle cx="12" cy="4" r="1.4" fill="currentColor"/><circle cx="4" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/>'),
  pointNumbers: svg('<circle cx="4" cy="12" r="1.6" fill="currentColor"/><text x="7" y="9" font-size="8" font-family="monospace" fill="currentColor" stroke="none">12</text>'),
  primitiveNumbers: svg('<path d="M2.5 13.5 L5 3.5 L13.5 3.5 L11 13.5 Z"/><text x="5.3" y="11" font-size="6.5" font-family="monospace" fill="currentColor" stroke="none">3</text>'),
  shading: svg('<path d="M8 1.8 L14 5 L14 11 L8 14.2 L2 11 L2 5 Z"/><path d="M2 5 L8 8.2 L14 5 M8 8.2 L8 14.2"/>'),
  projection: svg('<path d="M2 4 L8 2 L14 4 L14 12 L8 14 L2 12 Z" stroke-dasharray="2 1.5"/><path d="M5 6.5 H11 V11 H5 Z"/>'),
  home: svg('<path d="M2.5 8 L8 3 L13.5 8"/><path d="M4.5 7 L4.5 13 L11.5 13 L11.5 7"/>'),
  checker: svg('<rect x="2" y="2" width="12" height="12"/><path d="M2 2 H8 V8 H2 Z M8 8 H14 V14 H8 Z" fill="currentColor" stroke="none"/>'),
  uvView: svg('<rect x="2" y="2" width="12" height="12" stroke-dasharray="2 1.5"/><text x="3.6" y="11" font-size="6.5" font-family="monospace" fill="currentColor" stroke="none">UV</text>'),
  frame: svg('<path d="M2 5.5 V2 H5.5 M10.5 2 H14 V5.5 M14 10.5 V14 H10.5 M5.5 14 H2 V10.5"/><rect x="5.5" y="5.5" width="5" height="5"/>'),
} as const;

/** The projection button shows the camera's projection: on in orthographic, the name in its tooltip. */
export function showProjection(container: HTMLElement, projection: Projection): void {
  const button = container.querySelector<HTMLButtonElement>('.viewport-toolbar button[data-item="projection"]');
  if (button === null) return;
  button.dataset["state"] = projection;
  setTip(button, `Projection (O): ${projection}`);
  button.classList.toggle("active", projection === "orthographic");
  button.setAttribute("aria-pressed", String(projection === "orthographic"));
}
