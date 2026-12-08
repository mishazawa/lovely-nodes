/**
 * The host's pictures for node types (ADR 0032): given a type's `icon` id, the
 * picture drawn inside its nodes' boxes and beside its label in the Tab menu, or
 * null for none. The library ships no icon set. An `<img>` still loading (or
 * broken) is skipped and drawn once it has loaded.
 */
export type NodeIcon = (id: string) => CanvasImageSource | null;

/**
 * Whether `source` can be drawn now: an image element only once it has loaded
 * with a size (a broken one never); a canvas, bitmap or video frame always.
 */
export function iconReady(source: CanvasImageSource): boolean {
  if (isImage(source)) return source.complete && source.naturalWidth > 0;
  return true;
}

/**
 * The picture of icon `id` if it can be drawn now, else null. An `<img>` still
 * loading (or not yet given a `src`) is passed to `onLoad`, so the caller can draw again when it arrives.
 */
export function readyIcon(nodeIcon: NodeIcon | undefined, id: string | null, onLoad: (image: HTMLImageElement) => void): CanvasImageSource | null {
  if (nodeIcon === undefined || id === null) return null;
  const source = nodeIcon(id);
  if (source === null) return null;
  if (iconReady(source)) return source;
  // Not drawable yet: still loading, or with no `src` yet (which counts as complete). A broken one never loads.
  if (isImage(source)) onLoad(source);
  return null;
}

/** Whether `source` is an image element (told by its fields, so this runs headless too). */
export function isImage(source: CanvasImageSource): source is HTMLImageElement {
  return "complete" in source && "naturalWidth" in source;
}
