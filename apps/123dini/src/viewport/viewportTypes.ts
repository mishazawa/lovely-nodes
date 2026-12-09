// What the viewport gives the app and takes from it (mountViewport.ts).
import type { Geometry } from "../geometry/index.js";
import type { Camera } from "./camera.js";
import type { DisplayOptions, OptionStorage } from "./displayOptions.js";
import type { MeshBuffers } from "./meshBuffers.js";
import type { ComponentType } from "./picking.js";

/**
 * The picked elements: their class and numbers, ascending. Edges are numbered as in
 * `geometryEdges`; a command's selection also carries their point pairs, flattened.
 */
export type ComponentSelection = { readonly type: ComponentType; readonly elements: readonly number[]; readonly pairs?: readonly number[] };

/** What the user asked to do with the selection: delete it, or make a group of it. */
export type SelectionCommand = "delete" | "group";

export type ViewportOptions = {
  /** Called for G over the viewport, and Delete/Backspace with a non-empty selection, when no selector is on. */
  readonly onSelectionCommand?: (command: SelectionCommand, selection: ComponentSelection) => void;
  /** Called for Enter over the viewport when no selector is on: the app may start one. */
  readonly onEnter?: () => void;
  /** Called when a selector ends by Enter (accepted, with the picks) or Esc (not accepted). */
  readonly onSelectorEnd?: (accepted: boolean, selection: ComponentSelection) => void;
  /** Where display options are kept; `localStorage` when omitted (none if it is unavailable). */
  readonly storage?: OptionStorage;
};

/** A selector (ADR 0016): what the HUD says, the classes that may be picked, and the picks to start from. */
export type SelectorStart = {
  readonly prompt: string;
  readonly types: readonly ComponentType[];
  readonly selection: ComponentSelection;
};

export type Viewport = {
  /**
   * Draw this geometry from now on (undefined: nothing). The first geometry with points
   * is framed. `buffers` are its draw buffers when they were built elsewhere (the cook
   * worker, ADR 0020); without them the viewport builds them.
   */
  show(geometry: Geometry | undefined, buffers?: MeshBuffers): void;
  /** Draw the templated nodes' wire from now on (ADR 0022): segment ends from `templateLines`. Never picked. */
  showTemplate(lines: Float32Array): void;
  /** Move the camera so the current geometry fills the view, keeping its angle. */
  frame(): void;
  /** The camera now, for tests and for saving a view later. */
  camera(): Camera;
  /** The picked elements. */
  selection(): ComponentSelection;
  /** Replace the picked elements (and the class picked). */
  select(selection: ComponentSelection): void;
  /** Whether a left press picks (select mode) or tumbles (view mode). */
  setSelectMode(on: boolean): void;
  /** Start a selector: select mode, the picks given, Enter/Esc end it (`onSelectorEnd`). */
  startSelector(start: SelectorStart): void;
  /** End the selector without telling the app (it ended it), back to view mode. */
  endSelector(): void;
  /** Whether a selector is on. */
  selecting(): boolean;
  /** The display options now. */
  displayOptions(): DisplayOptions;
  /** Change display options; they are stored and the toolbar follows. */
  setDisplayOptions(options: DisplayOptions): void;
  dispose(): void;
};
