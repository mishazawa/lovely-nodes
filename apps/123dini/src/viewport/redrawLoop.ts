// The viewport's redraw loop: whatever changed asks for a frame, and the next animation
// frame draws once, however many asked. The frame sizes the canvas to its CSS box in
// device pixels and hands the sizes to `draw`.

export type FrameSize = {
  /** The canvas's CSS box. */
  readonly cssWidth: number;
  readonly cssHeight: number;
  /** Its backing store in device pixels, at least 1 × 1. */
  readonly width: number;
  readonly height: number;
  readonly ratio: number;
};

export type RedrawLoop = {
  /** Draw on the next animation frame. */
  request(): void;
  dispose(): void;
};

/** The backing store size for a CSS box at a device pixel ratio. */
export function frameSize(cssWidth: number, cssHeight: number, ratio: number): FrameSize {
  return { cssWidth, cssHeight, ratio, width: Math.max(1, Math.round(cssWidth * ratio)), height: Math.max(1, Math.round(cssHeight * ratio)) };
}

export function redrawLoop(canvas: HTMLCanvasElement, draw: (size: FrameSize) => void): RedrawLoop {
  let pending = 0;
  return {
    request() {
      if (pending !== 0) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        const size = frameSize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1);
        if (canvas.width !== size.width || canvas.height !== size.height) {
          canvas.width = size.width;
          canvas.height = size.height;
        }
        draw(size);
      });
    },
    dispose() {
      if (pending !== 0) cancelAnimationFrame(pending);
      pending = 0;
    },
  };
}
