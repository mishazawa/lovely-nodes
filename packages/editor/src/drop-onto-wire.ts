import { portsOf, type Command, type Graph, type InputRef, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { GestureContext, Modifiers } from "./gesture.js";
import { wireUnder } from "./hit-test.js";
import { insertIntoWire, type InsertIntoWirePlan } from "./insert-into-wire.js";
import type { InsertTarget } from "./scene.js";

/**
 * Whether dragging `paths` may end in a drop onto a wire (docs/editor/gestures.md "Drop
 * a node onto a wire"): exactly one node, with no wires at all, and at least
 * one input (fixed or multi) and one output. A multi-selection only moves.
 */
export function canDropOntoWire(graph: Graph, types: NodeTypeRegistry | undefined, paths: readonly Path[]): boolean {
  if (types === undefined || paths.length !== 1) return false;
  const path = paths[0];
  const node = path === undefined ? undefined : graph.nodes[path];
  if (node === undefined) return false;
  if (graph.wires.some((wire) => wire.from.node === path || wire.to.node === path)) return false;
  const ports = portsOf(node, types);
  if (ports === undefined || ports.outputs.length === 0) return false;
  return ports.inputs.length > 0 || ports.multiInput !== undefined;
}

/**
 * The wire the dragged node `path` would be inserted into with the pointer at
 * `point`: the wire under it (the nearest when several are), with whether an
 * input of the node accepts its type. Null while Shift is held, or with no
 * wire under the pointer.
 */
export function dropOntoWireTarget(context: GestureContext, path: Path, point: Point, modifiers: Modifiers): InsertTarget | null {
  if (modifiers.shift) return null;
  const plan = planAt(context, path, point);
  return plan === null ? null : { wire: plan.wire, accepted: plan.accepted };
}

/** The transaction of dropping `path` at `point`: the two connects of `insertIntoWire`, or null when it lands on no wire. */
export function dropOntoWireCommands(context: GestureContext, path: Path, point: Point, modifiers: Modifiers): readonly Command[] | null {
  if (modifiers.shift) return null;
  return planAt(context, path, point)?.commands ?? null;
}

function planAt(context: GestureContext, path: Path, point: Point): (InsertIntoWirePlan & { readonly wire: InputRef }) | null {
  const { graph, types } = context;
  const node = graph.nodes[path];
  if (types === undefined || node === undefined) return null;
  const wire = wireUnder(context.scene, point);
  const ports = portsOf(node, types);
  if (wire === null || ports === undefined) return null;
  const plan = insertIntoWire({ graph, types, wire, path, ports });
  return plan === null ? null : { ...plan, wire };
}
