// The reference grid on the XZ plane, as line segments: `lines` lines each way, `step`
// apart, centred at the origin. The axes through the origin come separately so they
// are drawn in their colours: X and Z on the plane, Y upright (drawn only in
// orthographic views, where it lies across the view).
export type GroundGrid = {
  /** Segment ends, `xyz` each, two per segment, without the axes. */
  readonly lines: Float32Array;
  /** The X axis through the origin, as one segment. */
  readonly xAxis: Float32Array;
  /** The Y axis through the origin, as tall as the grid is wide. */
  readonly yAxis: Float32Array;
  /** The Z axis through the origin. */
  readonly zAxis: Float32Array;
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
    xAxis: new Float32Array([-extent, 0, 0, extent, 0, 0]),
    yAxis: new Float32Array([0, -extent, 0, 0, extent, 0]),
    zAxis: new Float32Array([0, 0, -extent, 0, 0, extent]),
  };
}
