import { DOT_TYPE, getNodeType, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { GestureContext } from "./gesture.js";
import { hitTest } from "./hit-test.js";
import { selectWire } from "./selection.js";
import { tabCreate, type TabCreateResult } from "./tab-create.js";

/**
 * Alt+click at `point` (network space): when it lands on a wire, a dot is
 * created centred on the click and inserted into that wire, as the Tab menu
 * does on a selected wire: `node/create` of the dot, then the two connects,
 * one transaction. The dot becomes the selection. Null when the press is not
 * on a wire or dots are not registered: the press is then an ordinary one.
 */
export function dotOnWire(context: GestureContext, types: NodeTypeRegistry, network: Path, point: Point): TabCreateResult | null {
  const hit = hitTest(context.scene, point);
  if (hit === null || hit.kind !== "wire" || getNodeType(types, DOT_TYPE) === undefined) return null;
  return tabCreate({
    graph: context.graph,
    types,
    nodeType: DOT_TYPE,
    network,
    at: point,
    selection: selectWire(hit.to),
    layout: context.layout,
  });
}
