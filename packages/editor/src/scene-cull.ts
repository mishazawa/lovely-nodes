import type { Rect } from "./geometry.js";
import type { SceneCurve, SceneNode, SceneWire } from "./scene.js";
import { toNetwork, type View, type ViewportSize } from "./view.js";

/**
 * How far past the visible rectangle, in screen pixels, items are still drawn:
 * room for the type label right of a node and for a wire bulging out of its
 * end points' box, so nothing pops in at the edge while panning.
 */
export const CULL_MARGIN = 240;

/** The part of the network the viewport shows, in network space, grown by `CULL_MARGIN` on each side. */
export function visibleArea(view: View, size: ViewportSize): Rect {
  const topLeft = toNetwork(view, { x: -CULL_MARGIN, y: -CULL_MARGIN });
  const bottomRight = toNetwork(view, { x: size.width + CULL_MARGIN, y: size.height + CULL_MARGIN });
  return { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y };
}

/**
 * The nodes and wires worth drawing for a viewport: those whose bounds meet
 * `area` (from `visibleArea`), in scene order. Hit-testing reads the whole
 * scene, so culling changes only what is drawn.
 */
export function visibleItems(
  nodes: readonly SceneNode[],
  wires: readonly SceneWire[],
  area: Rect,
): { nodes: SceneNode[]; wires: SceneWire[] } {
  const shownNodes: SceneNode[] = [];
  for (const node of nodes) {
    if (rectsMeet(node.box, area)) shownNodes.push(node);
  }
  const shownWires: SceneWire[] = [];
  for (const wire of wires) {
    if (rectsMeet(curveBounds(wire), area)) shownWires.push(wire);
  }
  return { nodes: shownNodes, wires: shownWires };
}

/** A box around a Bézier curve: it lies inside the hull of its four points. */
export function curveBounds(curve: SceneCurve): Rect {
  const xs = [curve.start.x, curve.control1.x, curve.control2.x, curve.end.x];
  const ys = [curve.start.y, curve.control1.y, curve.control2.y, curve.end.y];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function rectsMeet(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}
