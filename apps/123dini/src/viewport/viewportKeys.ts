// What a key over the viewport does, decided from the key and the viewport's state. Pure,
// so the key map is tested headless; viewportInput.ts listens and mountViewport.ts acts.
// F frames the selection, else everything; H goes home; W cycles shading; O switches
// perspective and orthographic; U switches the 3D and UV views (ADR 0025); Space+2/3/4 look from the top, front, right, Space+1 goes
// back; S enters select mode, 2 picks points, 3 edges, 4 primitives, Esc goes back to view
// mode; Delete/Backspace and G send the selection (edges: only G, ADR 0015). Enter asks
// the app for a selector (ADR 0016): while one is on, Enter accepts it and Esc cancels.
import type { ViewAxis } from "./camera.js";
import type { ComponentType } from "./picking.js";
import type { ComponentSelection, SelectionCommand } from "./viewportTypes.js";

/** Space + digit: the axis views, as in Houdini's Space + numpad-less keys. */
const SPACE_VIEWS: Readonly<Record<string, ViewAxis>> = { "2": "+y", "3": "+z", "4": "+x" };

export type KeyPress = {
  /** `KeyboardEvent.key`. */
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
};

export type KeyState = {
  /** Whether Space is down. */
  readonly spaceHeld: boolean;
  /** The classes the selector on may pick; undefined when none is on. */
  readonly selector: readonly ComponentType[] | undefined;
  readonly selection: ComponentSelection;
};

export type KeyAction =
  | { readonly type: "holdSpace" }
  | { readonly type: "lookAlong"; readonly axis: ViewAxis }
  | { readonly type: "freeView" }
  | { readonly type: "frameSelection" }
  | { readonly type: "home" }
  | { readonly type: "toggleProjection" }
  | { readonly type: "cycleShading" }
  | { readonly type: "toggleUvView" }
  | { readonly type: "selectMode"; readonly on: boolean }
  | { readonly type: "pickClass"; readonly component: ComponentType }
  | { readonly type: "askSelector" }
  | { readonly type: "endSelector"; readonly accepted: boolean }
  | { readonly type: "command"; readonly command: SelectionCommand }
  /** The key is the viewport's but does nothing now (a class the selector does not pick). */
  | { readonly type: "none" };

const PLAIN_KEYS: Readonly<Record<string, KeyAction>> = {
  f: { type: "frameSelection" },
  h: { type: "home" },
  o: { type: "toggleProjection" },
  w: { type: "cycleShading" },
  u: { type: "toggleUvView" },
  s: { type: "selectMode", on: true },
};

const CLASS_KEYS: Readonly<Record<string, ComponentType>> = { "2": "point", "3": "edge", "4": "primitive" };

/** What a key press does; undefined when it is not the viewport's (the browser keeps it). */
export function keyAction(press: KeyPress, state: KeyState): KeyAction | undefined {
  if (press.ctrlKey || press.metaKey || press.altKey) return undefined;
  const key = press.key.toLowerCase();
  if (key === " ") return { type: "holdSpace" };
  if (state.spaceHeld && key === "1") return { type: "freeView" };
  const axis = SPACE_VIEWS[key];
  if (state.spaceHeld && axis !== undefined) return { type: "lookAlong", axis };
  const plain = PLAIN_KEYS[key];
  if (plain !== undefined) return plain;
  if (key === "enter") return state.selector === undefined ? { type: "askSelector" } : { type: "endSelector", accepted: true };
  if (key === "escape") return state.selector === undefined ? { type: "selectMode", on: false } : { type: "endSelector", accepted: false };
  const component = CLASS_KEYS[key];
  if (component !== undefined) {
    return state.selector !== undefined && !state.selector.includes(component) ? { type: "none" } : { type: "pickClass", component };
  }
  if (state.selector !== undefined) return undefined;
  if (key === "g") return { type: "command", command: "group" };
  // Edges can be grouped, not deleted (Blast works on points and primitives).
  if ((key === "delete" || key === "backspace") && state.selection.elements.length > 0 && state.selection.type !== "edge") {
    return { type: "command", command: "delete" };
  }
  return undefined;
}

/** The line along the top of the viewport: the mode, the picks, the keys that apply. */
export function hudText(selection: ComponentSelection, selectMode: boolean, selector: { readonly prompt: string; readonly types: readonly ComponentType[] } | undefined): string {
  const what = selection.type === "point" ? "points" : selection.type === "edge" ? "edges" : "primitives";
  const count = selection.elements.length;
  const commands = selection.type === "edge" ? "G group" : "Del blast · G group";
  if (selector !== undefined) {
    const keys = selector.types.map((type) => (type === "point" ? "2 points" : type === "edge" ? "3 edges" : "4 primitives"));
    const switching = keys.length > 1 ? ` · ${keys.join(" · ")}` : "";
    return `${selector.prompt}: select ${what} · ${count} selected${switching} · Enter accept · Esc cancel`;
  }
  if (selectMode) return `Select ${what} · ${count} selected · 2 points · 3 edges · 4 primitives · Alt+drag tumbles · ${commands} · Esc view`;
  return count > 0 ? `${count} ${what} selected · S select · ${commands}` : "S to select";
}
