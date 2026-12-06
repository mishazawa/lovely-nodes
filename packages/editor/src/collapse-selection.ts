import {
  SUBNET_INPUT_TYPE,
  SUBNET_OUTPUT_TYPE,
  childPath,
  collapseIntoSubnetCommands,
  compareOutputRefs,
  type Command,
  type Graph,
  type NodeTypeRegistry,
  type OutputRef,
  type Path,
  type PlanError,
} from "@lovely-nodes/core";
import { LAYOUT_LAYER_HEIGHT } from "./auto-layout.js";
import { NODE_HEIGHT, type Point } from "./geometry.js";
import type { LayoutChange } from "./history.js";
import { layoutBounds, nodeBoxAt, nodeRow, rectCentre, type Layout } from "./layout.js";
import type { Selection } from "./scene.js";
import { selectNode } from "./selection.js";

export type CollapseSelectionInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  readonly selection: Selection;
  readonly layout: Layout;
};

/**
 * Collapsing the selection, ready to dispatch as one history entry: the
 * planner's commands, the positions of the nodes it creates (`layout.after`;
 * `before` is empty, undo deletes them) and the new selection.
 */
export type SubnetEdit =
  | {
      readonly ok: true;
      readonly commands: readonly Command[];
      readonly layout: LayoutChange;
      readonly selection: Selection;
    }
  | { readonly ok: false; readonly error: PlanError };

/**
 * Shift+C: collapses the selected nodes into a new subnet (`collapseIntoSubnetCommands`).
 * Outer sources and outward outputs are numbered left to right by their node's x in the
 * layout. The moved nodes keep their positions, so their relative layout inside is
 * unchanged; the new `subnet_input`s sit in a row above them, the `subnet_output`s in a
 * row below. The subnet lands at the selection's centre and becomes the selection.
 */
export function collapseSelection(input: CollapseSelectionInput): SubnetEdit {
  const { graph, types, selection, layout } = input;
  const compareSources = (a: OutputRef, b: OutputRef): number => {
    const ax = layout[a.node]?.x ?? 0;
    const bx = layout[b.node]?.x ?? 0;
    return ax !== bx ? ax - bx : compareOutputRefs(a, b);
  };
  const plan = collapseIntoSubnetCommands(graph, types, selection.nodes, { compareSources });
  if (!plan.ok) return plan;

  const bounds = layoutBounds(layout, selection.nodes) ?? { x: 0, y: 0, width: 0, height: 0 };
  const centre = rectCentre(bounds);
  const after: Record<Path, Point> = { [plan.subnet]: nodeBoxAt(centre) };
  const inputs = boundaryNodes(plan.commands, plan.subnet, SUBNET_INPUT_TYPE);
  const outputs = boundaryNodes(plan.commands, plan.subnet, SUBNET_OUTPUT_TYPE);
  const inputRow = nodeRow(inputs.length, centre.x, bounds.y - LAYOUT_LAYER_HEIGHT);
  const outputRow = nodeRow(outputs.length, centre.x, bounds.y + bounds.height + LAYOUT_LAYER_HEIGHT - NODE_HEIGHT);
  placeRow(after, inputs, inputRow);
  placeRow(after, outputs, outputRow);

  return { ok: true, commands: plan.commands, layout: { before: {}, after }, selection: selectNode(plan.subnet) };
}

/** Paths of the nodes of `nodeType` the commands create inside `subnet`, in creation order. */
function boundaryNodes(commands: readonly Command[], subnet: Path, nodeType: string): Path[] {
  const paths: Path[] = [];
  for (const command of commands) {
    if (command.type !== "node/create" || command.parent !== subnet || command.nodeType !== nodeType) continue;
    if (command.name !== undefined) paths.push(childPath(subnet, command.name));
  }
  return paths;
}

function placeRow(positions: Record<Path, Point>, paths: readonly Path[], row: readonly Point[]): void {
  paths.forEach((path, index) => {
    const point = row[index];
    if (point !== undefined) positions[path] = point;
  });
}
