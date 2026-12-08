// Picking: which primitive or point is under the pointer, or inside a dragged box, and
// how a pick changes the selection. Pure: a camera, a viewport size and a geometry in,
// element numbers out, so it is tested headless. Occlusion is ignored for box picks:
// a box takes every element whose centre projects into it, hidden or not.
import { mat4, vec4 } from "gl-matrix";
import { geometryEdges, positions, triangulate, type Geometry } from "../geometry/index.js";
import { cameraEye, depthRow, projectionMatrix, viewMatrix, type Camera } from "./camera.js";

/** What is picked: points, primitives, or edges (numbered as in `geometryEdges`, ADR 0015). */
export type ComponentType = "point" | "primitive" | "edge";

export type Ray = { readonly origin: readonly [number, number, number]; readonly direction: readonly [number, number, number] };

/** A pixel rectangle in the viewport, any two opposite corners. */
export type PixelRect = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

/** How a pick combines with the selection: plain click, Shift, Ctrl/Cmd, Ctrl+Shift. */
export type PickMode = "replace" | "add" | "toggle" | "remove";

export function viewProjection(camera: Camera, width: number, height: number): mat4 {
  return mat4.multiply(mat4.create(), projectionMatrix(camera, width / Math.max(1, height)), viewMatrix(camera));
}

/**
 * World → screen for one camera and viewport: the view-projection matrix, and the row
 * that gives a point's depth in front of the eye (in both projections; clip w is 1 in
 * orthographic).
 */
export type ScreenView = { readonly matrix: mat4; readonly depth: readonly [number, number, number, number] };

export function screenView(camera: Camera, width: number, height: number): ScreenView {
  return { matrix: viewProjection(camera, width, height), depth: depthRow(camera) };
}

/** The ray from the eye through pixel (x, y) of a `width` × `height` viewport (y down). */
export function cameraRay(camera: Camera, width: number, height: number, x: number, y: number): Ray {
  const inverse = mat4.invert(mat4.create(), viewProjection(camera, width, height)) ?? mat4.create();
  const ndcX = (x / width) * 2 - 1;
  const ndcY = 1 - (y / height) * 2;
  const far = vec4.transformMat4(vec4.create(), [ndcX, ndcY, 1, 1], inverse);
  if (camera.projection === "orthographic") {
    // Parallel rays: from the pixel on the plane through the eye, along the view.
    const near = vec4.transformMat4(vec4.create(), [ndcX, ndcY, -1, 1], inverse);
    const [dx, dy, dz] = depthRow(camera);
    const back = camera.distance * 0.01;
    return { origin: [(near[0] as number) - dx * back, (near[1] as number) - dy * back, (near[2] as number) - dz * back], direction: [dx, dy, dz] };
  }
  const eye = cameraEye(camera);
  const fx = (far[0] as number) / (far[3] as number);
  const fy = (far[1] as number) / (far[3] as number);
  const fz = (far[2] as number) / (far[3] as number);
  const length = Math.hypot(fx - eye[0], fy - eye[1], fz - eye[2]);
  return { origin: eye, direction: [(fx - eye[0]) / length, (fy - eye[1]) / length, (fz - eye[2]) / length] };
}

/** Where a click landed in pixels, for picking lines: the points' pixels (`projectPoints`) and how near counts. */
export type LinePick = { readonly projected: Float32Array; readonly x: number; readonly y: number; readonly radius: number };

/**
 * The nearest primitive under the pointer, or -1: a closed polygon the ray hits
 * (triangulated as drawn), or, given `lines`, an open polyline (or a two-corner
 * polygon) passing within `radius` pixels. A line lying on a face wins over it.
 */
export function pickPrimitive(geometry: Geometry, ray: Ray, lines?: LinePick): number {
  const p = positions(geometry).values;
  const { primStart, vertexPoint, primClosed } = geometry;
  let best = -1;
  let bestT = Infinity;
  const triangles = triangulate(geometry);
  for (let t = 0; t < triangles.primitives.length; t++) {
    const a = (vertexPoint[triangles.vertices[t * 3] as number] as number) * 3;
    const b = (vertexPoint[triangles.vertices[t * 3 + 1] as number] as number) * 3;
    const c = (vertexPoint[triangles.vertices[t * 3 + 2] as number] as number) * 3;
    const hit = rayTriangle(ray, p, a, b, c);
    if (hit < bestT) {
      bestT = hit;
      best = triangles.primitives[t] as number;
    }
  }
  if (lines === undefined) return best;
  let bestLine = -1;
  let bestLineT = Infinity;
  let bestPixels = Infinity;
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (primClosed[prim] === 1 && end - start !== 2) continue;
    for (let v = start; v + 1 < end; v++) {
      const hit = segmentHit(p, lines, ray, vertexPoint[v] as number, vertexPoint[v + 1] as number);
      if (hit === undefined) continue;
      // The nearest in pixels; between equally near ones, the nearer to the eye.
      if (hit.pixels < bestPixels - 1e-9 || (Math.abs(hit.pixels - bestPixels) <= 1e-9 && hit.t < bestLineT)) {
        bestPixels = hit.pixels;
        bestLineT = hit.t;
        bestLine = prim;
      }
    }
  }
  return bestLine >= 0 && bestLineT <= bestT * 1.001 + 1e-6 ? bestLine : best;
}

/** How far segment (a, b) passes from the click in pixels and from the eye in space, if within the radius and in front. */
function segmentHit(p: Float32Array, lines: LinePick, ray: Ray, a: number, b: number): { pixels: number; t: number } | undefined {
  const q = lines.projected;
  if ((q[a * 3 + 2] as number) <= 0 || (q[b * 3 + 2] as number) <= 0) return undefined;
  const ax = q[a * 3] as number, ay = q[a * 3 + 1] as number;
  const dx = (q[b * 3] as number) - ax, dy = (q[b * 3 + 1] as number) - ay;
  const length2 = dx * dx + dy * dy;
  const s = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((lines.x - ax) * dx + (lines.y - ay) * dy) / length2));
  const pixels = Math.hypot(ax + s * dx - lines.x, ay + s * dy - lines.y);
  if (pixels > lines.radius) return undefined;
  // The point of the segment there (linear in screen space: close enough for choosing).
  const x = (p[a * 3] as number) + s * ((p[b * 3] as number) - (p[a * 3] as number));
  const y = (p[a * 3 + 1] as number) + s * ((p[b * 3 + 1] as number) - (p[a * 3 + 1] as number));
  const z = (p[a * 3 + 2] as number) + s * ((p[b * 3 + 2] as number) - (p[a * 3 + 2] as number));
  return { pixels, t: Math.hypot(x - ray.origin[0], y - ray.origin[1], z - ray.origin[2]) };
}

/** Möller–Trumbore: the distance along the ray to triangle (a, b, c) (offsets into `p`), Infinity for a miss. */
function rayTriangle(ray: Ray, p: Float32Array, a: number, b: number, c: number): number {
  const ax = p[a] as number, ay = p[a + 1] as number, az = p[a + 2] as number;
  const e1x = (p[b] as number) - ax, e1y = (p[b + 1] as number) - ay, e1z = (p[b + 2] as number) - az;
  const e2x = (p[c] as number) - ax, e2y = (p[c + 1] as number) - ay, e2z = (p[c + 2] as number) - az;
  const [dx, dy, dz] = ray.direction;
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return Infinity;
  const inv = 1 / det;
  const tx = ray.origin[0] - ax, ty = ray.origin[1] - ay, tz = ray.origin[2] - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > 1e-9 ? t : Infinity;
}

/** Where each point lands in pixels (x, y, and its depth in front of the eye; ≤ 0 is behind it). */
export function projectPoints(geometry: Geometry, view: ScreenView, width: number, height: number): Float32Array {
  const p = positions(geometry).values;
  const out = new Float32Array(geometry.points.count * 3);
  const m = view.matrix;
  const [dx, dy, dz, dw] = view.depth;
  for (let i = 0; i < geometry.points.count; i++) {
    const x = p[i * 3] as number, y = p[i * 3 + 1] as number, z = p[i * 3 + 2] as number;
    const cx = (m[0] as number) * x + (m[4] as number) * y + (m[8] as number) * z + (m[12] as number);
    const cy = (m[1] as number) * x + (m[5] as number) * y + (m[9] as number) * z + (m[13] as number);
    const cw = (m[3] as number) * x + (m[7] as number) * y + (m[11] as number) * z + (m[15] as number);
    out[i * 3] = ((cx / cw + 1) / 2) * width;
    out[i * 3 + 1] = ((1 - cy / cw) / 2) * height;
    out[i * 3 + 2] = dx * x + dy * y + dz * z + dw;
  }
  return out;
}

/** The point nearest pixel (x, y) within `radius` pixels, in front of the eye, or -1. */
export function pickPoint(projected: Float32Array, x: number, y: number, radius: number): number {
  let best = -1;
  let bestDistance = radius;
  for (let i = 0; i < projected.length / 3; i++) {
    if ((projected[i * 3 + 2] as number) <= 0) continue;
    const distance = Math.hypot((projected[i * 3] as number) - x, (projected[i * 3 + 1] as number) - y);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}

function inside(rect: PixelRect, x: number, y: number): boolean {
  return x >= Math.min(rect.x0, rect.x1) && x <= Math.max(rect.x0, rect.x1) && y >= Math.min(rect.y0, rect.y1) && y <= Math.max(rect.y0, rect.y1);
}

/** The points in front of the eye that project into the rectangle, ascending. */
export function pointsInRect(projected: Float32Array, rect: PixelRect): number[] {
  const out: number[] = [];
  for (let i = 0; i < projected.length / 3; i++) {
    if ((projected[i * 3 + 2] as number) > 0 && inside(rect, projected[i * 3] as number, projected[i * 3 + 1] as number)) out.push(i);
  }
  return out;
}

/** The primitives whose centre (the mean of their points' pixels) is in the rectangle, all their points in front of the eye. */
export function primitivesInRect(geometry: Geometry, projected: Float32Array, rect: PixelRect): number[] {
  const { primStart, vertexPoint } = geometry;
  const out: number[] = [];
  for (let prim = 0; prim < geometry.primitives.count; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (end === start) continue;
    let sx = 0, sy = 0, front = true;
    for (let v = start; v < end; v++) {
      const point = vertexPoint[v] as number;
      sx += projected[point * 3] as number;
      sy += projected[point * 3 + 1] as number;
      if ((projected[point * 3 + 2] as number) <= 0) front = false;
    }
    if (front && inside(rect, sx / (end - start), sy / (end - start))) out.push(prim);
  }
  return out;
}

/** The edge (its number in `geometryEdges`) passing nearest pixel (x, y) within `radius` pixels, both ends in front of the eye, or -1. */
export function pickEdge(geometry: Geometry, projected: Float32Array, x: number, y: number, radius: number): number {
  const edges = geometryEdges(geometry);
  let best = -1;
  let bestDistance = radius;
  for (let e = 0; e * 2 < edges.length; e++) {
    const a = edges[e * 2] as number;
    const b = edges[e * 2 + 1] as number;
    if ((projected[a * 3 + 2] as number) <= 0 || (projected[b * 3 + 2] as number) <= 0) continue;
    const ax = projected[a * 3] as number, ay = projected[a * 3 + 1] as number;
    const dx = (projected[b * 3] as number) - ax, dy = (projected[b * 3 + 1] as number) - ay;
    const length2 = dx * dx + dy * dy;
    const s = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length2));
    const distance = Math.hypot(ax + s * dx - x, ay + s * dy - y);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = e;
    }
  }
  return best;
}

/** The edges whose midpoint projects into the rectangle, both ends in front of the eye. */
export function edgesInRect(geometry: Geometry, projected: Float32Array, rect: PixelRect): number[] {
  const edges = geometryEdges(geometry);
  const out: number[] = [];
  for (let e = 0; e * 2 < edges.length; e++) {
    const a = edges[e * 2] as number;
    const b = edges[e * 2 + 1] as number;
    if ((projected[a * 3 + 2] as number) <= 0 || (projected[b * 3 + 2] as number) <= 0) continue;
    const mx = ((projected[a * 3] as number) + (projected[b * 3] as number)) / 2;
    const my = ((projected[a * 3 + 1] as number) + (projected[b * 3 + 1] as number)) / 2;
    if (inside(rect, mx, my)) out.push(e);
  }
  return out;
}

/** The selection after a pick: element numbers, ascending, each once. */
export function applyPick(selection: readonly number[], picked: readonly number[], mode: PickMode): number[] {
  const result = new Set(mode === "replace" ? [] : selection);
  for (const element of picked) {
    if (mode === "remove") result.delete(element);
    else if (mode === "toggle" && result.has(element)) result.delete(element);
    else result.add(element);
  }
  return [...result].sort((a, b) => a - b);
}

/** The pick mode of a click's modifier keys, as in Houdini. */
export function pickModeFor(keys: { readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly metaKey: boolean }): PickMode {
  const ctrl = keys.ctrlKey || keys.metaKey;
  if (ctrl && keys.shiftKey) return "remove";
  if (ctrl) return "toggle";
  if (keys.shiftKey) return "add";
  return "replace";
}

/** A number drawn over an element: its text and pixel position. */
/** A number to draw: its text, where on screen (CSS pixels), and its distance from the eye along the view (clip w). */
export type NumberLabel = { readonly text: string; readonly x: number; readonly y: number; readonly depth: number };

/**
 * Point or primitive numbers to draw, at the point or at the projection of the
 * primitive's centroid (ADR 0018), for the elements in front of the eye and inside
 * the viewport; at most `limit` of them.
 */
export function numberLabels(
  geometry: Geometry,
  type: "point" | "primitive",
  projected: Float32Array,
  view: ScreenView,
  width: number,
  height: number,
  limit: number,
  /** The number shown for each point, when it is not the point's own (the UV view shows the source points'). */
  pointNumbers?: Int32Array,
): NumberLabel[] {
  const labels: NumberLabel[] = [];
  const inside = (x: number, y: number) => x >= 0 && x <= width && y >= 0 && y <= height;
  if (type === "point") {
    for (let i = 0; i < geometry.points.count && labels.length < limit; i++) {
      const x = projected[i * 3] as number;
      const y = projected[i * 3 + 1] as number;
      const depth = projected[i * 3 + 2] as number;
      if (depth > 0 && inside(x, y)) labels.push({ text: String(pointNumbers?.[i] ?? i), x, y, depth });
    }
    return labels;
  }
  const p = positions(geometry).values;
  const m = view.matrix;
  const [dx, dy, dz, dw] = view.depth;
  const { primStart, vertexPoint } = geometry;
  for (let prim = 0; prim < geometry.primitives.count && labels.length < limit; prim++) {
    const start = primStart[prim] as number;
    const end = primStart[prim + 1] as number;
    if (end === start) continue;
    let cx = 0, cy = 0, cz = 0;
    for (let v = start; v < end; v++) {
      const point = (vertexPoint[v] as number) * 3;
      cx += p[point] as number;
      cy += p[point + 1] as number;
      cz += p[point + 2] as number;
    }
    const n = end - start;
    cx /= n;
    cy /= n;
    cz /= n;
    const clipX = (m[0] as number) * cx + (m[4] as number) * cy + (m[8] as number) * cz + (m[12] as number);
    const clipY = (m[1] as number) * cx + (m[5] as number) * cy + (m[9] as number) * cz + (m[13] as number);
    const clipW = (m[3] as number) * cx + (m[7] as number) * cy + (m[11] as number) * cz + (m[15] as number);
    const depth = dx * cx + dy * cy + dz * cz + dw;
    if (clipW <= 0 || depth <= 0) continue;
    const x = ((clipX / clipW + 1) / 2) * width;
    const y = ((1 - clipY / clipW) / 2) * height;
    if (inside(x, y)) labels.push({ text: String(prim), x, y, depth });
  }
  return labels;
}
