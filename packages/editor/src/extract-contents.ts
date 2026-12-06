import {
  childPath,
  extractSubnetCommands,
  nameOf,
  parentOf,
  type Graph,
  type NodeTypeRegistry,
  type Path,
} from "@lovely-nodes/core";
import { autoLayout } from "./auto-layout.js";
import type { SubnetEdit } from "./collapse-selection.js";
import type { Point } from "./geometry.js";
import { layoutBounds, nodeBoxAt, rectCentre, type Layout } from "./layout.js";
import { selectNodes } from "./selection.js";

export type ExtractContentsInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  /** The subnet to extract. */
  readonly path: Path;
  readonly layout: Layout;
};

/**
 * The Parameter panel's "Extract contents": replaces the subnet at `path` with its
 * children (`extractSubnetCommands`). The children keep their relative layout, moved so
 * their centre lands on the subnet's, and become the selection. Children never laid out
 * (the subnet was never opened) are laid out first. `layout.before` holds the children's
 * positions inside under their old paths, so undo puts them back there.
 */
export function extractContents(input: ExtractContentsInput): SubnetEdit {
  const { graph, types, path } = input;
  const plan = extractSubnetCommands(graph, types, path);
  if (!plan.ok) return plan;

  const layout = autoLayout(graph, input.layout, path);
  const network = parentOf(path);
  const moves: { from: Path; to: Path }[] = [];
  for (const command of plan.commands) {
    if (command.type !== "node/reparent" || command.parent !== network) continue;
    moves.push({ from: command.path, to: childPath(network, command.name ?? nameOf(command.path)) });
  }

  const bounds = layoutBounds(layout, moves.map((move) => move.from));
  const subnetAt = layout[path];
  let shift: Point = { x: 0, y: 0 };
  if (bounds !== null && subnetAt !== undefined) {
    const from = nodeBoxAt(rectCentre(bounds));
    shift = { x: subnetAt.x - from.x, y: subnetAt.y - from.y };
  }
  const before: Record<Path, Point> = {};
  const after: Record<Path, Point> = {};
  for (const move of moves) {
    const position = layout[move.from];
    if (position === undefined) continue;
    before[move.from] = position;
    after[move.to] = { x: position.x + shift.x, y: position.y + shift.y };
  }
  return { ok: true, commands: plan.commands, layout: { before, after }, selection: selectNodes(plan.extracted) };
}
