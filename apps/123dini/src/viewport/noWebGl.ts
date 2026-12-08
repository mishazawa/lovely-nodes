// Where WebGL2 is missing: a message in place of the view, and a viewport that does nothing.
import { DEFAULT_CAMERA } from "./camera.js";
import { loadDisplayOptions, type OptionStorage } from "./displayOptions.js";
import type { ComponentSelection, Viewport } from "./viewportTypes.js";

export function noWebGlViewport(container: HTMLElement, storage: OptionStorage | undefined): Viewport {
  const message = document.createElement("div");
  message.className = "viewport-message";
  message.textContent = "WebGL2 is not available in this browser.";
  container.append(message);
  const none: ComponentSelection = { type: "primitive", elements: [] };
  return {
    show() {},
    showTemplate() {},
    frame() {},
    camera: () => DEFAULT_CAMERA,
    selection: () => none,
    select() {},
    setSelectMode() {},
    startSelector() {},
    endSelector() {},
    selecting: () => false,
    displayOptions: () => loadDisplayOptions(storage),
    setDisplayOptions() {},
    dispose: () => message.remove(),
  };
}
