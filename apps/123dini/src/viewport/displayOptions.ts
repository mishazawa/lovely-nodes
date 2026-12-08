// What the viewport shows besides the geometry itself (ADR 0018): every point as a dot,
// point and primitive numbers, and the shading mode. Viewer state, not scene state:
// kept in localStorage, not in the scene file. Pure apart from the storage passed in.

export type Shading = "wireframe" | "shaded" | "shadedWire";

export type DisplayOptions = {
  /** Every point as a dot, not only the points no primitive uses. */
  readonly points: boolean;
  readonly pointNumbers: boolean;
  readonly primitiveNumbers: boolean;
  readonly shading: Shading;
};

export const DEFAULT_DISPLAY_OPTIONS: DisplayOptions = { points: false, pointNumbers: false, primitiveNumbers: false, shading: "shadedWire" };

const SHADINGS: readonly Shading[] = ["wireframe", "shaded", "shadedWire"];

/** The shading after `shading` in the W cycle: wireframe → shaded → shaded + wire → wireframe. */
export function nextShading(shading: Shading): Shading {
  return SHADINGS[(SHADINGS.indexOf(shading) + 1) % SHADINGS.length] as Shading;
}

/** Options from stored text: each known field that has the right type, defaults for the rest. */
export function parseDisplayOptions(text: string | null): DisplayOptions {
  if (text === null) return DEFAULT_DISPLAY_OPTIONS;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return DEFAULT_DISPLAY_OPTIONS;
  }
  if (typeof data !== "object" || data === null) return DEFAULT_DISPLAY_OPTIONS;
  const record = data as Record<string, unknown>;
  const flag = (name: "points" | "pointNumbers" | "primitiveNumbers") => (typeof record[name] === "boolean" ? (record[name] as boolean) : DEFAULT_DISPLAY_OPTIONS[name]);
  const shading = SHADINGS.find((value) => value === record["shading"]) ?? DEFAULT_DISPLAY_OPTIONS.shading;
  return { points: flag("points"), pointNumbers: flag("pointNumbers"), primitiveNumbers: flag("primitiveNumbers"), shading };
}

/** The key the options are stored under. */
export const DISPLAY_OPTIONS_KEY = "123dini.viewport.display";

/** The part of `Storage` the options need; localStorage in the app. */
export type OptionStorage = Pick<Storage, "getItem" | "setItem">;

/** The stored options, or the defaults when there is no storage or it fails. */
export function loadDisplayOptions(storage: OptionStorage | undefined): DisplayOptions {
  try {
    return parseDisplayOptions(storage?.getItem(DISPLAY_OPTIONS_KEY) ?? null);
  } catch {
    return DEFAULT_DISPLAY_OPTIONS;
  }
}

/** Stores the options; a storage that fails (full, private mode) is ignored. */
export function saveDisplayOptions(storage: OptionStorage | undefined, options: DisplayOptions): void {
  try {
    storage?.setItem(DISPLAY_OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // The options are a convenience; losing them is not an error.
  }
}
