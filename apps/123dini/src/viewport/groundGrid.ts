// The reference grid on the XZ plane, as line segments: `lines` lines each way, `step`
// apart, centred at the origin. The two lines through the origin come separately so
// they can be drawn brighter.
export type GroundGrid = {
  /** Segment ends, `xyz` each, two per segment, without the axes. */
  readonly lines: Float32Array;
  /** The X axis and the Z axis through the origin. */
  readonly axes: Float32Array;
};

export function groundGrid(halfCount: number, step: number): GroundGrid {
  const extent = halfCount * step;
  const lines: number[] = [];
  for (let i = -halfCount; i <= halfCount; i++) {
    if (i === 0) continue;
    const at = i * step;
    lines.push(-extent, 0, at, extent, 0, at);
    lines.push(at, 0, -extent, at, 0, extent);
  }
  return {
    lines: new Float32Array(lines),
    axes: new Float32Array([-extent, 0, 0, extent, 0, 0, 0, 0, -extent, 0, 0, extent]),
  };
}
