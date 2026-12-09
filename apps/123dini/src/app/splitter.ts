// A splitter handle: a drag along one axis reports how far the pointer moved since the
// press. DOM edge; what the move does to the layout is paneLayout.ts's.

export type SplitterDrag = {
  /** The press: take the sizes the drag is measured against. */
  readonly start: () => void;
  /** Pixels moved since the press, along the axis (right or down is positive). */
  readonly move: (moved: number) => void;
  readonly end: () => void;
};

export function mountSplitter(handle: HTMLElement, axis: "x" | "y", drag: SplitterDrag): void {
  let from: number | undefined;
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    from = axis === "x" ? event.clientX : event.clientY;
    handle.classList.add("dragging");
    drag.start();
  });
  handle.addEventListener("pointermove", (event) => {
    if (from === undefined) return;
    drag.move((axis === "x" ? event.clientX : event.clientY) - from);
  });
  const finish = (): void => {
    if (from === undefined) return;
    from = undefined;
    handle.classList.remove("dragging");
    drag.end();
  };
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
}
