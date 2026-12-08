// The UV view's pure parts (ADR 0025): its grid (the 0..1 square and tenths inside it),
// its camera (fixed looking down -Z at the uv plane, orthographic: tumbling is ignored,
// pan and dolly kept), and the mapping of picks between the source geometry's numbers
// and the uv geometry's (one point per vertex; primitives the same).
import { geometryEdges, type Geometry, type UvGeometry } from "../geometry/index.js";
import type { Bounds } from "./bounds.js";
import { DEFAULT_CAMERA, frameBounds, type Camera } from "./camera.js";
import type { ComponentSelection } from "./viewportTypes.js";

export type UvGrid = {
  /** The lines at tenths inside the square, segment ends `xyz`. */
  readonly lines: Float32Array;
  /** The border of the 0..1 square. */
  readonly frame: Float32Array;
};

export function uvGrid(): UvGrid {
  const lines: number[] = [];
  for (let i = 1; i < 10; i++) {
    const at = i / 10;
    lines.push(at, 0, 0, at, 1, 0);
    lines.push(0, at, 0, 1, at, 0);
  }
  const frame = [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0];
  return { lines: new Float32Array(lines), frame: new Float32Array(frame) };
}

/** The 0..1 square, framed when nothing with uv is shown. */
export const UV_SQUARE: Bounds = { min: [0, 0, 0], max: [1, 1, 0] };

/** The UV view's camera keeps looking straight down -Z, orthographic, whatever a move asks. */
export function uvCamera(camera: Camera): Camera {
  return { ...camera, yaw: 0, pitch: 0, projection: "orthographic" };
}

/** The UV view's home: the uv bounds (else the unit square) framed. */
export function uvHomeCamera(bounds: Bounds | undefined, aspect: number): Camera {
  return uvCamera(frameBounds(uvCamera(DEFAULT_CAMERA), bounds ?? UV_SQUARE, aspect));
}

/** Picks made in the uv geometry as the source geometry's: points by the points their vertices refer to, edges by their point pairs. */
export function picksToSource(uv: UvGeometry, source: Geometry, picked: ComponentSelection): ComponentSelection {
  if (picked.type === "primitive") return picked;
  if (picked.type === "point") return { type: "point", elements: unique(picked.elements.map((point) => uv.sourcePoint[point] ?? -1)) };
  const sourceIndex = edgeIndex(geometryEdges(source));
  const uvEdges = geometryEdges(uv.geometry);
  const elements: number[] = [];
  for (const edge of picked.elements) {
    const a = uv.sourcePoint[uvEdges[edge * 2] as number];
    const b = uv.sourcePoint[uvEdges[edge * 2 + 1] as number];
    if (a === undefined || b === undefined) continue;
    const found = sourceIndex.get(pairKey(a, b));
    if (found !== undefined) elements.push(found);
  }
  return { type: "edge", elements: unique(elements) };
}

/** The source geometry's picks as the uv geometry's: a point is every vertex on it, an edge every uv edge between its points. */
export function picksToUv(uv: UvGeometry, source: Geometry, selection: ComponentSelection): ComponentSelection {
  if (selection.type === "primitive") return selection;
  if (selection.type === "point") {
    const chosen = new Set(selection.elements);
    const elements: number[] = [];
    for (let point = 0; point < uv.sourcePoint.length; point++) if (chosen.has(uv.sourcePoint[point] as number)) elements.push(point);
    return { type: "point", elements };
  }
  const sourceEdges = geometryEdges(source);
  const chosen = new Set<string>();
  for (const edge of selection.elements) {
    const a = sourceEdges[edge * 2];
    const b = sourceEdges[edge * 2 + 1];
    if (a !== undefined && b !== undefined) chosen.add(pairKey(a, b));
  }
  const uvEdges = geometryEdges(uv.geometry);
  const elements: number[] = [];
  for (let edge = 0; edge * 2 < uvEdges.length; edge++) {
    const a = uv.sourcePoint[uvEdges[edge * 2] as number] as number;
    const b = uv.sourcePoint[uvEdges[edge * 2 + 1] as number] as number;
    if (chosen.has(pairKey(a, b))) elements.push(edge);
  }
  return { type: "edge", elements };
}

function edgeIndex(edges: Int32Array): Map<string, number> {
  const index = new Map<string, number>();
  for (let edge = 0; edge * 2 < edges.length; edge++) index.set(pairKey(edges[edge * 2] as number, edges[edge * 2 + 1] as number), edge);
  return index;
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function unique(values: readonly number[]): number[] {
  return [...new Set(values.filter((value) => value >= 0))].sort((a, b) => a - b);
}
