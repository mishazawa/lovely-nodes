// The geometry the UV view draws (ADR 0025): each vertex becomes a point of its own at
// (u, v, 0), the primitives keep their numbers and corners. With a uv, the points also
// carry it as point `uv` (the same column as P), so the checker tiles the UV view too. Pure; the viewport builds
// draw buffers and picks from it as from any geometry.
import { createAttribute } from "./attribute.js";
import { getAttribute, type Geometry } from "./geometry.js";

export type UvGeometry = {
  readonly geometry: Geometry;
  /** Per point of `geometry` (one per vertex of the source), the source point its vertex refers to. */
  readonly sourcePoint: Int32Array;
  /** Whether the source has a `uv` (vertex or point); without one every point is at the origin. */
  readonly hasUv: boolean;
};

/** The source's primitives laid out in uv space: vertex `uv`, else point `uv`, else nothing. */
export function uvGeometry(source: Geometry): UvGeometry {
  const vertices = source.vertices.count;
  const p = createAttribute("vector", vertices);
  const out = p.values;
  const vertexUv = floatValues(source, "vertex");
  const pointUv = vertexUv === undefined ? floatValues(source, "point") : undefined;
  const rows = vertexUv ?? pointUv;
  if (rows !== undefined) {
    const count = vertexUv !== undefined ? vertices : source.points.count;
    const size = count === 0 ? 0 : rows.length / count;
    for (let v = 0; v < vertices; v++) {
      const row = vertexUv !== undefined ? v : (source.vertexPoint[v] as number);
      out[v * 3] = size > 0 ? (rows[row * size] as number) : 0;
      out[v * 3 + 1] = size > 1 ? (rows[row * size + 1] as number) : 0;
    }
  }
  const vertexPoint = new Int32Array(vertices);
  for (let v = 0; v < vertices; v++) vertexPoint[v] = v;
  const geometry: Geometry = {
    points: { count: vertices, attributes: new Map(rows === undefined ? [["P", p]] : [["P", p], ["uv", p]]), groups: new Map() },
    vertices: { count: vertices, attributes: new Map(), groups: new Map() },
    primitives: { count: source.primitives.count, attributes: new Map(), groups: new Map() },
    detail: { count: 1, attributes: new Map() },
    vertexPoint,
    primStart: source.primStart,
    primClosed: source.primClosed,
    edgeGroups: new Map(),
  };
  return { geometry, sourcePoint: source.vertexPoint, hasUv: rows !== undefined };
}

function floatValues(geometry: Geometry, elementClass: "vertex" | "point"): Float32Array | undefined {
  const attribute = getAttribute(geometry, elementClass, "uv");
  if (attribute === undefined || attribute.type === "int" || attribute.type === "string") return undefined;
  return attribute.values;
}
