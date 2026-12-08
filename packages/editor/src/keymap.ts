/**
 * The network view's keymap (map "Editor gestures" → "Keymap"): action names
 * bound to key combos, Houdini-like defaults that the editor option `keymap`
 * partly overrides. Pure: parses combos, resolves `Mod` for a platform and
 * matches a key press to an action. Pointer gestures and their modifiers are
 * not configurable and do not go through here.
 */

/** Every action a key can be bound to. */
export type KeymapAction =
  | "undo"
  | "redo"
  | "selectAll"
  | "copy"
  | "cut"
  | "paste"
  | "delete"
  | "tabMenu"
  | "enter"
  | "up"
  | "frame"
  | "collapse"
  | "networkBox"
  | "layout"
  | "colour"
  | "shape"
  | "stickyNote"
  | "bypass"
  | "template"
  | "templateAdd"
  | "lock"
  | "display"
  | "knife"
  | "wireStroke"
  | "cancel";

/** Actions that last while their key is held down; auto-repeat is ignored for them. */
export type HoldAction = "knife" | "wireStroke";

/** `Mod` is Cmd on `"mac"` and Ctrl on `"other"`. */
export type Platform = "mac" | "other";

/**
 * The editor option `keymap`: an action → one combo or several. Each action
 * given replaces that action's default bindings (an empty list unbinds it);
 * actions left out keep their defaults. A combo is modifiers and one key
 * joined by `+`, case-insensitive: `"Mod+Shift+Z"`, `"Delete"`, `"Y"`.
 * Modifiers: `Mod`, `Cmd` (`Meta`), `Ctrl`, `Alt` (`Option`), `Shift`.
 */
export type Keymap = Partial<Readonly<Record<KeymapAction, string | readonly string[]>>>;

/** One parsed combo: the key (normalized, see `normalizeKey`) and exactly which modifiers it needs. */
export type KeyCombo = {
  readonly key: string;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
};

export type KeyBinding = { readonly action: KeymapAction; readonly combo: KeyCombo };

/** A keymap with defaults filled in and every combo parsed for one platform, in table order. */
export type ResolvedKeymap = readonly KeyBinding[];

/** The parts of a keyboard event the keymap reads. */
export type KeyPress = {
  /** `KeyboardEvent.key`. */
  readonly key: string;
  readonly meta: boolean;
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly alt?: boolean;
  /** `KeyboardEvent.code`: lets letter and digit combos work when `key` is another layout's letter or an Alt symbol. */
  readonly code?: string;
  /** True for an auto-repeated keydown. */
  readonly repeat?: boolean;
};

/** The defaults (docs/editor/keymap.md), in the order bindings are tried. */
export const DEFAULT_KEYMAP: Readonly<Record<KeymapAction, readonly string[]>> = {
  undo: ["Mod+Z"],
  redo: ["Mod+Shift+Z"],
  selectAll: ["Mod+A"],
  copy: ["Mod+C"],
  cut: ["Mod+X"],
  paste: ["Mod+V"],
  delete: ["Delete", "Backspace"],
  tabMenu: ["Tab"],
  enter: ["I"],
  up: ["U"],
  frame: ["H"],
  collapse: ["Shift+C"],
  networkBox: ["Shift+O"],
  layout: ["L"],
  colour: ["C"],
  shape: ["Shift+Z"],
  stickyNote: ["Shift+P"],
  bypass: ["Q"],
  template: ["W"],
  templateAdd: ["Shift+W"],
  lock: [],
  display: ["R"],
  knife: ["Y"],
  wireStroke: ["J"],
  cancel: ["Escape"],
};

const ACTIONS = Object.keys(DEFAULT_KEYMAP) as readonly KeymapAction[];

export function isKeymapAction(name: string): name is KeymapAction {
  return (ACTIONS as readonly string[]).includes(name);
}

export function isHoldAction(action: KeymapAction): action is HoldAction {
  return action === "knife" || action === "wireStroke";
}

/** Key name aliases accepted in combos, after lower-casing. */
const KEY_ALIASES: Readonly<Record<string, string>> = {
  esc: "escape",
  del: "delete",
  space: " ",
  spacebar: " ",
  return: "enter",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
};

/** Lower-cases a key name and resolves aliases (`Esc` → `escape`, `Space` → `" "`). */
export function normalizeKey(key: string): string {
  const lower = key.toLowerCase();
  return KEY_ALIASES[lower] ?? lower;
}

/** Parses `"Mod+Shift+Z"` for `platform`; null when it has no key, two keys or an unknown modifier. */
export function parseCombo(text: string, platform: Platform): KeyCombo | null {
  const parts = text.split("+").map((part) => part.trim());
  // "Mod++" or a trailing "+" means the plus key itself.
  if (text.endsWith("++") || text === "+") {
    parts.splice(parts.length - 2, 2, "+");
  }
  const key = parts.pop();
  if (key === undefined || key === "") return null;
  let shift = false;
  let alt = false;
  let ctrl = false;
  let meta = false;
  for (const part of parts) {
    const modifier = part.toLowerCase();
    if (modifier === "mod") {
      if (platform === "mac") meta = true;
      else ctrl = true;
    } else if (modifier === "cmd" || modifier === "command" || modifier === "meta") meta = true;
    else if (modifier === "ctrl" || modifier === "control") ctrl = true;
    else if (modifier === "alt" || modifier === "option" || modifier === "opt") alt = true;
    else if (modifier === "shift") shift = true;
    else return null;
  }
  return { key: normalizeKey(key), shift, alt, ctrl, meta };
}

/**
 * Fills in the defaults and parses every combo for `platform`. Throws on an
 * unknown action name or a combo that does not parse, naming it, so a bad
 * config fails when the view mounts rather than silently losing a key.
 */
export function resolveKeymap(overrides: Keymap = {}, platform: Platform): ResolvedKeymap {
  for (const name of Object.keys(overrides)) {
    if (!isKeymapAction(name)) throw new Error(`lovely-nodes keymap: unknown action "${name}"`);
  }
  const bindings: KeyBinding[] = [];
  for (const action of ACTIONS) {
    const given = overrides[action];
    const combos = given === undefined ? DEFAULT_KEYMAP[action] : typeof given === "string" ? [given] : given;
    for (const text of combos) {
      const combo = parseCombo(text, platform);
      if (combo === null) throw new Error(`lovely-nodes keymap: cannot read "${text}" for "${action}"`);
      bindings.push({ action, combo });
    }
  }
  return bindings;
}

/** The platform for a `navigator.platform` (or user agent) string. */
export function platformOf(name: string): Platform {
  return /mac|iphone|ipad|ipod/i.test(name) ? "mac" : "other";
}

/**
 * The action a key press triggers, or null. The first binding whose key and
 * modifiers all match wins. Nothing matches while a text field (the Tab
 * menu's search, an in-place editor) has focus, nor on an auto-repeat of a
 * hold key.
 */
export function matchKey(press: KeyPress, keymap: ResolvedKeymap, textFocused = false): KeymapAction | null {
  if (textFocused) return null;
  for (const binding of keymap) {
    if (!sameModifiers(press, binding.combo) || !sameKey(press, binding.combo.key)) continue;
    if (press.repeat === true && isHoldAction(binding.action)) return null;
    return binding.action;
  }
  return null;
}

/** True when letting go of `press` ends the hold of `held`: its key comes up, whatever modifiers are down by then. */
export function releasesHold(press: KeyPress, keymap: ResolvedKeymap, held: HoldAction): boolean {
  return keymap.some((binding) => binding.action === held && sameKey(press, binding.combo.key));
}

function sameModifiers(press: KeyPress, combo: KeyCombo): boolean {
  return press.shift === combo.shift && (press.alt ?? false) === combo.alt && press.ctrl === combo.ctrl && press.meta === combo.meta;
}

/**
 * Matches by `key`; when `key` is not a Latin letter or digit (another
 * layout's letter, an Alt symbol), by the physical key instead.
 */
function sameKey(press: KeyPress, key: string): boolean {
  const pressed = normalizeKey(press.key);
  if (pressed === key) return true;
  if (/^[a-z0-9]$/.test(pressed)) return false;
  const physical = physicalKey(press.code);
  return physical !== null && physical === key;
}

function physicalKey(code: string | undefined): string | null {
  if (code === undefined) return null;
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter !== null) return letter[1]!.toLowerCase();
  const digit = /^Digit([0-9])$/.exec(code);
  return digit !== null ? digit[1]! : null;
}

/** Readable names for normalized keys that are not a single character. */
const KEY_LABELS: Readonly<Record<string, string>> = {
  " ": "Space",
  escape: "Esc",
  arrowup: "Up",
  arrowdown: "Down",
  arrowleft: "Left",
  arrowright: "Right",
};

/** How a combo is shown beside a menu item: `"Cmd+C"`, `"Shift+C"`, `"Delete"`. */
export function comboLabel(combo: KeyCombo): string {
  const parts: string[] = [];
  if (combo.ctrl) parts.push("Ctrl");
  if (combo.alt) parts.push("Alt");
  if (combo.shift) parts.push("Shift");
  if (combo.meta) parts.push("Cmd");
  const named = KEY_LABELS[combo.key];
  if (named !== undefined) parts.push(named);
  else if (combo.key.length === 1) parts.push(combo.key.toUpperCase());
  else parts.push(combo.key.charAt(0).toUpperCase() + combo.key.slice(1));
  return parts.join("+");
}

/** The label of the first combo bound to `action`, or null when the keymap leaves it unbound. */
export function keyLabel(keymap: ResolvedKeymap, action: KeymapAction): string | null {
  const binding = keymap.find((candidate) => candidate.action === action);
  return binding === undefined ? null : comboLabel(binding.combo);
}
